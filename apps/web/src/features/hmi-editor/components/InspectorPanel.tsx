"use client";

import {
  SGUE_FLOW_STATES,
  SGUE_PIPE_PRESET_TABLE,
  SGUE_PIPE_STYLES,
  SGUE_PIPE_STYLE_IDS,
  type SgueDeviceObject,
  type SgueObject,
  type SguePipeObject,
  type SguePipePreset,
  type SguePipeStyle,
  type SgueTextObject,
} from "@idt/hmi-core/model";
import {
  EgLayers as Layers,
  EgPalette as Palette,
  EgPanelRightClose as PanelRightClose,
  EgTimeSeriesDatabase as Database,
  EgUndo as RotateCcw,
  EgZap as Zap,
  EgZoomIn as ZoomIn,
  EgZoomOut as ZoomOut,
} from "@/icons/energy-glyph";
import { useEffect, useState } from "react";

import {
  AssetDownloadButton,
  InspectorControls,
  OverallExportSection,
  ProjectFileSection,
  SelectionSection,
  UiObjectControls,
  useInspectorTarget,
} from "./InspectorControls";
import { ElementDataAndActionTabs } from "./ElementDataAndActionTabs";
import {
  NGX_CARD_CLS,
  NGX_INPUT_CLS,
  NGX_LABEL_CLS,
  NgxSelect,
  type NgxSelectOption,
} from "./NgxSelect";
import { useStudio } from "./StudioContext";

export interface InspectorPanelProps {
  onExport?: (key: string) => void;
  designEnabled?: boolean;
  onOpenAliasModal?: () => void;
  onOpenSummaryModal?: () => void;
  requestedTab?: { tab: "style" | "data" | "action"; seq: number } | null;
}

const DEVICE_STATUS_OPTIONS: readonly NgxSelectOption[] = [
  { value: "original", label: "默认原色", badge: "原色" },
  { value: "green", label: "运行高亮", badge: "运行" },
  { value: "yellow", label: "预警关注", badge: "预警" },
  { value: "red", label: "故障告警", badge: "告警" },
  { value: "gray", label: "离线停机", badge: "停机" },
];

const TEXT_ALIGN_OPTIONS: readonly NgxSelectOption[] = [
  { value: "left", label: "左对齐" },
  { value: "center", label: "居中" },
  { value: "right", label: "右对齐" },
];

const PIPE_PRESET_OPTIONS: readonly NgxSelectOption[] = SGUE_PIPE_PRESET_TABLE.map((p) => ({
  value: p.label,
  label: p.label,
}));

const PIPE_STYLE_OPTIONS: readonly NgxSelectOption[] = SGUE_PIPE_STYLES.map((label) => ({
  value: label,
  label,
}));

const PIPE_DIRECTION_OPTIONS: readonly NgxSelectOption[] = [
  { value: "forward", label: "正向流动", badge: "正向" },
  { value: "reverse", label: "反向流动", badge: "反向" },
];

const PIPE_FLOW_STATE_OPTIONS: readonly NgxSelectOption[] = SGUE_FLOW_STATES.map((st) => ({
  value: st.label,
  label: st.label,
}));

const TAG_CN_MAP: Record<string, string> = {
  Device: "设备",
  Pipe: "管线",
  Text: "文本",
  UI: "组件",
  Group: "编组",
  Canvas: "画布",
};

function CleanElementStyleTab({ object }: { object: SgueObject | undefined }) {
  const { store, zoom, setZoom } = useStudio();

  if (!object) {
    const devCount = store.project.objects.filter((o) => o.kind === "device").length;
    const pipeCount = store.project.objects.filter((o) => o.kind === "pipe").length;
    const uiCount = store.project.objects.filter((o) => o.kind === "ui" || o.kind === "text").length;

    return (
      <div className="space-y-3.5 pt-1 text-[12.5px] text-[#9fb5d1]">
        <div className={NGX_CARD_CLS}>
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[13px] font-semibold text-[#eaf2fd]">画布比例</strong>
            <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
              {store.project.canvas.width} × {store.project.canvas.height}
            </span>
          </div>

          <div className="mb-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setZoom(Math.max(40, zoom - 10))}
              className="inline-flex h-[34px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-[#283d59] bg-[#0c1728] text-[12px] text-[#dce8f8] transition hover:border-sky-400/50 hover:bg-[#13243d]"
            >
              <ZoomOut size={16} /> 缩小
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="inline-flex h-[34px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-sky-400/45 bg-sky-500/15 font-mono text-[12px] font-semibold text-sky-200 transition hover:bg-sky-500/25"
            >
              <RotateCcw size={15} /> {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom(Math.min(180, zoom + 10))}
              className="inline-flex h-[34px] flex-1 cursor-pointer items-center justify-center gap-1 rounded-[8px] border border-[#283d59] bg-[#0c1728] text-[12px] text-[#dce8f8] transition hover:border-sky-400/50 hover:bg-[#13243d]"
            >
              <ZoomIn size={16} /> 放大
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 rounded-[9px] border border-[#1f324b] bg-[#08111f] p-2.5 text-center">
            <div>
              <div className="font-mono text-[15px] font-bold text-sky-300">{devCount}</div>
              <div className="mt-0.5 text-[11px] text-[#7c95b6]">设备</div>
            </div>
            <div>
              <div className="font-mono text-[15px] font-bold text-emerald-300">{pipeCount}</div>
              <div className="mt-0.5 text-[11px] text-[#7c95b6]">管线</div>
            </div>
            <div>
              <div className="font-mono text-[15px] font-bold text-indigo-300">{uiCount}</div>
              <div className="mt-0.5 text-[11px] text-[#7c95b6]">组件</div>
            </div>
          </div>
        </div>

        {store.project.objects.length > 0 ? (
          <div className={NGX_CARD_CLS}>
            <div className="mb-2.5 flex items-center gap-1.5 text-[13px] font-semibold text-[#eaf2fd]">
              <Layers size={16} className="text-sky-400" />
              元素列表（{store.project.objects.length}）
            </div>
            <div className="sgue-scroll max-h-72 space-y-1 overflow-y-auto pr-0.5">
              {store.project.objects
                .filter((o) => o.kind !== "group")
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      store.setPrimary(item.id);
                      store.select([item.id]);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between rounded-[8px] border border-[#22354e] bg-[#0a1424] px-2.5 py-2 text-left transition hover:border-sky-400/55 hover:bg-[#12223a]"
                  >
                    <span className="truncate text-[12.5px] font-medium text-[#dce8f8]">
                      {item.name || "未命名图元"}
                    </span>
                    <span className="ml-2 shrink-0 rounded bg-[#162740] px-1.5 py-0.5 text-[10.5px] text-[#8db0dc]">
                      {item.kind === "pipe"
                        ? "管线"
                        : item.kind === "device"
                          ? "设备"
                          : item.kind === "text"
                            ? "文本"
                            : "组件"}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3.5 pt-1 text-[12.5px]">
      <div className={NGX_CARD_CLS}>
        <strong className="mb-2.5 block text-[13px] font-semibold text-[#eaf2fd]">基础外观</strong>

        <label className={NGX_LABEL_CLS}>
          <span>名称</span>
          <input
            className={NGX_INPUT_CLS}
            value={object.name}
            onChange={(e) => store.updateObject(object.id, { name: e.target.value })}
          />
        </label>

        <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]">
          <div className="flex items-center justify-between">
            <span>透明</span>
            <span className="font-mono text-sky-300">{Math.round((object.opacity ?? 1) * 100)}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={Math.round((object.opacity ?? 1) * 100)}
            onChange={(e) =>
              store.updateObject(object.id, { opacity: Number(e.target.value) / 100 })
            }
            className="h-1.5 w-full cursor-pointer accent-sky-400"
          />
        </label>
      </div>

      {object.kind === "device" ? (
        <div className={NGX_CARD_CLS}>
          <strong className="mb-2.5 block text-[13px] font-semibold text-[#eaf2fd]">状态色调</strong>
          <div className={NGX_LABEL_CLS}>
            <span>状态滤镜</span>
            <NgxSelect
              value={(object as SgueDeviceObject).status ?? "original"}
              options={DEVICE_STATUS_OPTIONS}
              searchable={false}
              onChange={(val) =>
                store.updateObject(object.id, {
                  status: val as NonNullable<SgueDeviceObject["status"]>,
                })
              }
            />
          </div>
        </div>
      ) : null}

      {object.kind === "text" ? (
        <div className={NGX_CARD_CLS}>
          <strong className="mb-2.5 block text-[13px] font-semibold text-[#eaf2fd]">文本样式</strong>
          <label className={NGX_LABEL_CLS}>
            <span>内容</span>
            <input
              className={NGX_INPUT_CLS}
              value={(object as SgueTextObject).content}
              onChange={(e) =>
                store.updateObject(object.id, { content: e.target.value } as Partial<SgueObject>)
              }
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className={NGX_LABEL_CLS}>
              <span>字号</span>
              <input
                type="number"
                min={10}
                max={96}
                className={NGX_INPUT_CLS}
                value={(object as SgueTextObject).fontSize}
                onChange={(e) =>
                  store.updateObject(object.id, {
                    fontSize: Math.max(10, Number(e.target.value) || 14),
                  } as Partial<SgueObject>)
                }
              />
            </label>
            <label className={NGX_LABEL_CLS}>
              <span>字色</span>
              <input
                type="color"
                className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1"
                value={(object as SgueTextObject).color || "#e2f1ff"}
                onChange={(e) =>
                  store.updateObject(object.id, { color: e.target.value } as Partial<SgueObject>)
                }
              />
            </label>
          </div>
        </div>
      ) : null}

      {object.kind === "ui" && object.ui ? (
        <div className={NGX_CARD_CLS}>
          <strong className="mb-2.5 block text-[13px] font-semibold text-[#eaf2fd]">组件样式</strong>
          {typeof object.ui.text === "string" || object.ui.kind === "text" || object.ui.kind === "label" ? (
            <>
              <label className={NGX_LABEL_CLS}>
                <span>文字</span>
                <input
                  className={NGX_INPUT_CLS}
                  value={object.ui.text ?? ""}
                  onChange={(e) =>
                    store.updateObject(object.id, {
                      ui: { ...object.ui, text: e.target.value },
                    } as Partial<SgueObject>)
                  }
                />
              </label>
              <div className="mb-2 grid grid-cols-2 gap-2.5">
                <label className={NGX_LABEL_CLS}>
                  <span>字号</span>
                  <input
                    type="number"
                    min={10}
                    max={96}
                    className={NGX_INPUT_CLS}
                    value={object.ui.fontSize ?? 18}
                    onChange={(e) =>
                      store.updateObject(object.id, {
                        ui: { ...object.ui, fontSize: Math.max(10, Number(e.target.value) || 16) },
                      } as Partial<SgueObject>)
                    }
                  />
                </label>
                <div className={NGX_LABEL_CLS}>
                  <span>对齐</span>
                  <NgxSelect
                    value={object.ui.textAlign ?? "center"}
                    options={TEXT_ALIGN_OPTIONS}
                    searchable={false}
                    onChange={(val) =>
                      store.updateObject(object.id, {
                        ui: { ...object.ui, textAlign: val as "left" | "center" | "right" },
                      } as Partial<SgueObject>)
                    }
                  />
                </div>
              </div>
            </>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5">
            <label className={NGX_LABEL_CLS}>
              <span>字色</span>
              <input
                type="color"
                className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1"
                value={object.ui.textColor || "#e2f1ff"}
                onChange={(e) =>
                  store.updateObject(object.id, {
                    ui: { ...object.ui, textColor: e.target.value },
                  } as Partial<SgueObject>)
                }
              />
            </label>
            <label className={NGX_LABEL_CLS}>
              <span>主色</span>
              <input
                type="color"
                className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1"
                value={
                  object.ui.stroke && object.ui.stroke !== "transparent"
                    ? object.ui.stroke
                    : "#38bdf8"
                }
                onChange={(e) =>
                  store.updateObject(object.id, {
                    ui: { ...object.ui, stroke: e.target.value },
                  } as Partial<SgueObject>)
                }
              />
            </label>
          </div>
        </div>
      ) : null}

      {object.kind === "pipe" ? (
        <div className={NGX_CARD_CLS}>
          <strong className="mb-2.5 block text-[13px] font-semibold text-[#eaf2fd]">管线样式</strong>
          <div className={NGX_LABEL_CLS}>
            <span>介质</span>
            <NgxSelect
              value={(object as SguePipeObject).style.preset}
              options={PIPE_PRESET_OPTIONS}
              searchable={false}
              onChange={(val) => {
                const hit = SGUE_PIPE_PRESET_TABLE.find((p) => p.label === val);
                const pObj = object as SguePipeObject;
                store.updateObject(object.id, {
                  style: {
                    ...pObj.style,
                    preset: val as SguePipePreset,
                    ...(hit ? { presetId: hit.id, color: hit.color, glow: hit.glow, width: hit.width } : {}),
                  },
                } as Partial<SgueObject>);
              }}
            />
          </div>

          <div className={NGX_LABEL_CLS}>
            <span>样式</span>
            <NgxSelect
              value={(object as SguePipeObject).style.style}
              options={PIPE_STYLE_OPTIONS}
              searchable={false}
              onChange={(val) => {
                const idx = SGUE_PIPE_STYLES.indexOf(val as SguePipeStyle);
                const pObj = object as SguePipeObject;
                store.updateObject(object.id, {
                  style: {
                    ...pObj.style,
                    style: val as SguePipeStyle,
                    ...(idx >= 0 ? { styleId: SGUE_PIPE_STYLE_IDS[idx] } : {}),
                  },
                } as Partial<SgueObject>);
              }}
            />
          </div>

          <div className="mb-2.5 grid grid-cols-2 gap-2.5">
            <label className={NGX_LABEL_CLS}>
              <span>颜色</span>
              <input
                type="color"
                className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1"
                value={(object as SguePipeObject).style.color || "#149cff"}
                onChange={(e) => {
                  const pObj = object as SguePipeObject;
                  store.updateObject(object.id, {
                    style: { ...pObj.style, color: e.target.value },
                  } as Partial<SgueObject>);
                }}
              />
            </label>
            <label className={NGX_LABEL_CLS}>
              <span>粗细</span>
              <input
                type="number"
                min={2}
                max={32}
                className={NGX_INPUT_CLS}
                value={(object as SguePipeObject).style.width}
                onChange={(e) => {
                  const pObj = object as SguePipeObject;
                  store.updateObject(object.id, {
                    style: { ...pObj.style, width: Math.max(2, Number(e.target.value) || 8) },
                  } as Partial<SgueObject>);
                }}
              />
            </label>
          </div>

          <div className={NGX_LABEL_CLS}>
            <span>流向</span>
            <NgxSelect
              value={(object as SguePipeObject).flow.direction}
              options={PIPE_DIRECTION_OPTIONS}
              searchable={false}
              onChange={(val) => {
                const pObj = object as SguePipeObject;
                store.updateObject(object.id, {
                  flow: { ...pObj.flow, direction: val as "forward" | "reverse" },
                } as Partial<SgueObject>);
              }}
            />
          </div>

          <div className={NGX_LABEL_CLS}>
            <span>状态</span>
            <NgxSelect
              value={(object as SguePipeObject).flow.state}
              options={PIPE_FLOW_STATE_OPTIONS}
              searchable={false}
              onChange={(val) => {
                const pObj = object as SguePipeObject;
                const stHit = SGUE_FLOW_STATES.find((s) => s.label === val);
                store.updateObject(object.id, {
                  flow: {
                    ...pObj.flow,
                    state: val,
                    ...(stHit ? { stateId: stHit.id } : {}),
                  },
                } as Partial<SgueObject>);
              }}
            />
          </div>

          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]">
            <div className="flex items-center justify-between">
              <span>流速</span>
              <span className="font-mono text-sky-300">
                {((object as SguePipeObject).flow.speed ?? 1).toFixed(2)}倍
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={300}
              step={5}
              value={Math.round(((object as SguePipeObject).flow.speed ?? 1) * 100)}
              onChange={(e) => {
                const pObj = object as SguePipeObject;
                store.updateObject(object.id, {
                  flow: { ...pObj.flow, speed: Number(e.target.value) / 100 },
                } as Partial<SgueObject>);
              }}
              className="h-1.5 w-full cursor-pointer accent-sky-400"
            />
          </label>
        </div>
      ) : null}
    </div>
  );
}

export function InspectorPanel({
  onExport,
  designEnabled = false,
  onOpenAliasModal,
  onOpenSummaryModal,
  requestedTab,
}: InspectorPanelProps) {
  const { store, setInspectorOpen } = useStudio();
  const target = useInspectorTarget();
  const uiObject = target.object && target.object.kind === "ui" ? target.object : undefined;

  const [activeTab, setActiveTab] = useState<"style" | "data" | "action">(
    designEnabled ? "style" : "data",
  );

  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  const tagCn = TAG_CN_MAP[target.tag] || target.tag;

  return (
    <aside
      className={`panel inspector-panel sgue-scroll relative h-full shrink-0 overflow-y-auto border-l border-sgue-line-2 bg-sgue-panel px-4 pb-8 ${
        designEnabled ? "w-[440px]" : "w-[480px]"
      }`}
    >
      <button
        type="button"
        className="inspector-collapse-button sticky top-3 z-[4] ml-auto grid h-9 w-9 cursor-pointer place-items-center rounded-[9px] border border-sgue-line-3 bg-[#16253b] text-sgue-fg-btn transition hover:border-sky-400/60 hover:bg-[#1e3350]"
        title="收起"
        aria-label="收起面板"
        onClick={() => setInspectorOpen(false)}
      >
        <PanelRightClose size={20} />
      </button>

      <div className="inspector-heading -mt-9 sticky top-0 z-[2] mr-[44px] flex h-14 items-center gap-2.5 border-b border-sgue-line-2 bg-sgue-panel pt-3.5 pr-2 pb-3.5 pl-0">
        <strong className="truncate text-[16px] font-semibold text-white">
          {target.object ? target.object.name || "选中元素" : "大屏配置"}
        </strong>
        <span className="ml-auto shrink-0 rounded-md border border-sky-400/30 bg-sky-500/15 px-2.5 py-1 text-[12px] font-semibold text-sky-200">
          {tagCn}
        </span>
      </div>

      <div className="sticky top-14 z-[3] mb-4 border-b border-sgue-line-2 bg-sgue-panel py-3">
        <div className="grid grid-cols-3 gap-1.5 rounded-[11px] border border-[#263d5b] bg-[#091322] p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("style")}
            className={`flex h-[40px] cursor-pointer items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold transition-all ${
              activeTab === "style"
                ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(14,165,233,0.35)]"
                : "text-[#a4b8d4] hover:bg-[#14253d] hover:text-white"
            }`}
          >
            <Palette size={18} />
            样式
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("data")}
            className={`flex h-[40px] cursor-pointer items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold transition-all ${
              activeTab === "data"
                ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(14,165,233,0.35)]"
                : "text-[#a4b8d4] hover:bg-[#14253d] hover:text-white"
            }`}
          >
            <Database size={18} />
            数据
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("action")}
            className={`flex h-[40px] cursor-pointer items-center justify-center gap-2 rounded-[8px] text-[14px] font-semibold transition-all ${
              activeTab === "action"
                ? "bg-gradient-to-b from-sky-500 to-sky-600 text-white shadow-[0_2px_10px_rgba(14,165,233,0.35)]"
                : "text-[#a4b8d4] hover:bg-[#14253d] hover:text-white"
            }`}
          >
            <Zap size={18} />
            动作
          </button>
        </div>
      </div>

      {activeTab === "style" ? (
        designEnabled ? (
          <div>
            <OverallExportSection onExport={onExport} />
            {uiObject ? <AssetDownloadButton object={uiObject} /> : null}
            {uiObject ? <UiObjectControls object={uiObject} /> : null}
            <SelectionSection onExport={onExport} />
            <InspectorControls />
            <ProjectFileSection onExport={onExport} />
          </div>
        ) : (
          <CleanElementStyleTab object={target.object} />
        )
      ) : (
        <ElementDataAndActionTabs
          object={target.object}
          tab={activeTab}
          onOpenAliasModal={() => onOpenAliasModal?.()}
          onOpenSummaryModal={() => onOpenSummaryModal?.()}
          onSelectObjectId={(id) => {
            store.setPrimary(id);
            store.select([id]);
          }}
        />
      )}
    </aside>
  );
}
