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
  type SguePipeStyleId,
  type SgueTextObject,
} from "@idt/hmi-core/model";
import { applyStyle, deriveGlow } from "@idt/hmi-core/pipeline";
import {
  EgPalette as Palette,
  EgPanelRightClose as PanelRightClose,
  EgTimeSeriesDatabase as Database,
  EgZap as Zap,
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
  value: p.id,
  label: p.label,
}));

const PIPE_STYLE_OPTIONS: readonly NgxSelectOption[] = SGUE_PIPE_STYLES.map((label, idx) => ({
  value: SGUE_PIPE_STYLE_IDS[idx] ?? "classic",
  label,
}));

const PIPE_DIRECTION_OPTIONS: readonly NgxSelectOption[] = [
  { value: "forward", label: "正向流动", badge: "正向" },
  { value: "reverse", label: "反向流动", badge: "反向" },
];

const PIPE_FLOW_STATE_OPTIONS: readonly NgxSelectOption[] = SGUE_FLOW_STATES.map((st) => ({
  value: st.id,
  label: st.label,
}));

function resolvePipePresetId(style: SguePipeObject["style"]): string {
  return (
    style.presetId ??
    SGUE_PIPE_PRESET_TABLE.find((p) => p.label === style.preset)?.id ??
    "liquid"
  );
}

function resolvePipeStyleId(style: SguePipeObject["style"]): SguePipeStyleId {
  if (style.styleId && (SGUE_PIPE_STYLE_IDS as readonly string[]).includes(style.styleId)) {
    return style.styleId;
  }
  const idx = SGUE_PIPE_STYLES.indexOf(style.style);
  return SGUE_PIPE_STYLE_IDS[idx >= 0 ? idx : 0] ?? "classic";
}

function resolvePipeStateId(flow: SguePipeObject["flow"]): SguePipeObject["flow"]["stateId"] {
  return (
    flow.stateId ??
    SGUE_FLOW_STATES.find((s) => s.label === flow.state)?.id ??
    "running"
  );
}

const TAG_CN_MAP: Record<string, string> = {
  Device: "设备",
  Pipe: "管线",
  Text: "文本",
  UI: "组件",
  Group: "编组",
  Canvas: "画布",
};

function CleanElementStyleTab({ object }: { object: SgueObject | undefined }) {
  const { store } = useStudio();

  if (!object) {
    const devCount = store.project.objects.filter((o) => o.kind === "device").length;
    const pipeCount = store.project.objects.filter((o) => o.kind === "pipe").length;
    const uiCount = store.project.objects.filter((o) => o.kind === "ui" || o.kind === "text").length;

    return (
      <div className="space-y-3.5 pt-1 text-[12.5px] text-[#9fb5d1]">
        <div className={NGX_CARD_CLS}>
          <div className="mb-3 flex items-center justify-between">
            <strong className="text-[13px] font-semibold text-[#eaf2fd]">画布概览</strong>
            <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
              {store.project.canvas.width} × {store.project.canvas.height}
            </span>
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

          <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#7f9bc0]">
            按住 <kbd className="rounded border border-[#2c4363] bg-[#0c182a] px-1 py-0.5 font-mono text-[10.5px] text-sky-200">Ctrl/⌘</kbd> + 鼠标滚轮可围绕光标缩放画布，点击左侧「元素树」可精准聚焦到对应锚点。
          </p>
        </div>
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

      {object.kind === "pipe" ? (() => {
        const pObj = object as SguePipeObject;
        const curPresetId = resolvePipePresetId(pObj.style);
        const curStyleId = resolvePipeStyleId(pObj.style);
        const curStateId = resolvePipeStateId(pObj.flow) ?? "running";
        const isStaticMetal = curStyleId === "realMetal" || curStyleId === "lightMetal";
        const isFlowActive = Boolean(pObj.flow.glow) && curStateId !== "stopped" && !isStaticMetal;

        return (
          <div className={NGX_CARD_CLS}>
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <strong className="text-[13px] font-semibold text-[#eaf2fd]">管线样式</strong>
              {isStaticMetal ? (
                <span className="rounded-full border border-slate-500/40 bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-300">
                  静态金属材质
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const nextOn = !isFlowActive;
                    store.updateObject(object.id, {
                      flow: {
                        ...pObj.flow,
                        glow: nextOn,
                        animated: nextOn,
                        stateId: nextOn && curStateId === "stopped" ? "running" : curStateId,
                        state: nextOn && curStateId === "stopped" ? "运行" : pObj.flow.state,
                      },
                    } as Partial<SgueObject>);
                  }}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    isFlowActive
                      ? "border-emerald-400/50 bg-emerald-500/18 text-emerald-200 hover:bg-emerald-500/28"
                      : "border-amber-400/50 bg-amber-500/18 text-amber-200 hover:bg-amber-500/28"
                  }`}
                  title="一键开启或关闭管线内部流动光效"
                >
                  {isFlowActive ? "● 流光流动中" : "○ 流光已关闭（点击开启）"}
                </button>
              )}
            </div>

            <div className={NGX_LABEL_CLS}>
              <span>介质</span>
              <NgxSelect
                value={curPresetId}
                options={PIPE_PRESET_OPTIONS}
                searchable={false}
                onChange={(val) => {
                  const hit = SGUE_PIPE_PRESET_TABLE.find((p) => p.id === val);
                  if (!hit) return;
                  // 保持高对比纯白流光芯与 100% 满管无断口质感（白管箭头除外，箭头需用主色凸显）
                  const nextInnerColor = curStyleId === "whiteArrow" ? hit.color : "#ffffff";
                  const nextStyle = {
                    ...pObj.style,
                    preset: hit.label as SguePipePreset,
                    presetId: hit.id,
                    color: hit.color,
                    glow: hit.glow,
                    innerColor: nextInnerColor,
                    innerOpacity: Math.max(0.92, pObj.style.innerOpacity ?? 0.95),
                    width: isStaticMetal ? Math.max(28, hit.width) : hit.width,
                  };
                  delete nextStyle.innerWidth;
                  const nextFlow = {
                    ...pObj.flow,
                    speed: hit.speed,
                    fillRatio: 1,
                    flowLength: hit.flowLength,
                    flowDensity: hit.flowDensity,
                    ...(isStaticMetal
                      ? {}
                      : {
                          glow: true,
                          animated: true,
                          stateId: "running" as const,
                          state: "运行",
                        }),
                  };
                  store.updateObject(object.id, {
                    style: nextStyle,
                    flow: nextFlow,
                  } as Partial<SgueObject>);
                }}
              />
            </div>

            <div className={NGX_LABEL_CLS}>
              <span>样式</span>
              <NgxSelect
                value={curStyleId}
                options={PIPE_STYLE_OPTIONS}
                searchable={false}
                onChange={(val) => {
                  const nextStyleId = (val as SguePipeStyleId) || "classic";
                  const wasStaticMetal = curStyleId === "realMetal" || curStyleId === "lightMetal";
                  const willBeStaticMetal =
                    nextStyleId === "realMetal" || nextStyleId === "lightMetal";
                  const applied = applyStyle(pObj, nextStyleId);
                  const nextStyle = { ...applied.style };
                  delete nextStyle.innerWidth;

                  // 从静态金属（自动撑到 ≥28px 平头）切回常规发光管线时，自动还原纤细圆头比例
                  if (wasStaticMetal && !willBeStaticMetal) {
                    const presetHit = SGUE_PIPE_PRESET_TABLE.find((p) => p.id === curPresetId);
                    if (nextStyle.width >= 24) {
                      nextStyle.width = presetHit?.width ?? 9;
                    }
                    nextStyle.cap = "round";
                  }

                  const normalizedInner = (nextStyle.innerColor || "").trim().toLowerCase();
                  const normalizedColor = (nextStyle.color || "").trim().toLowerCase();
                  const normalizedGlow = (nextStyle.glow || "").trim().toLowerCase();
                  if (nextStyleId === "whiteArrow") {
                    if (!normalizedInner || normalizedInner === "#fff" || normalizedInner === "#ffffff") {
                      nextStyle.innerColor = nextStyle.color;
                    }
                  } else if (!willBeStaticMetal) {
                    // 非白管箭头样式下，若内芯色与管壁色/同系浅光重色发糊，自动提亮为高对比纯白流光芯
                    if (
                      !normalizedInner ||
                      normalizedInner === normalizedColor ||
                      normalizedInner === normalizedGlow
                    ) {
                      nextStyle.innerColor = "#ffffff";
                      nextStyle.innerOpacity = Math.max(0.92, nextStyle.innerOpacity ?? 0.95);
                    }
                  }

                  store.updateObject(object.id, {
                    style: nextStyle,
                    flow: {
                      ...applied.flow,
                      fillRatio: Math.max(applied.flow.fillRatio ?? 1, 1),
                      animated: applied.flow.glow,
                    },
                  } as Partial<SgueObject>);
                }}
              />
            </div>

            <div className="mb-2.5 grid grid-cols-2 gap-2.5">
              <label className={NGX_LABEL_CLS}>
                <span>主色</span>
                <input
                  type="color"
                  className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1"
                  value={pObj.style.color || "#149cff"}
                  onChange={(e) => {
                    const nextColor = e.target.value;
                    const nextGlow = deriveGlow(nextColor);
                    const isWhiteArrow = curStyleId === "whiteArrow";
                    store.updateObject(object.id, {
                      style: {
                        ...pObj.style,
                        color: nextColor,
                        glow: nextGlow,
                        ...(isWhiteArrow ? { innerColor: nextColor } : {}),
                      },
                    } as Partial<SgueObject>);
                  }}
                />
              </label>
              <div className={NGX_LABEL_CLS}>
                <div className="flex items-center justify-between">
                  <span>流光色</span>
                  {(pObj.style.innerColor || "").toLowerCase() !== "#ffffff" &&
                  curStyleId !== "whiteArrow" ? (
                    <button
                      type="button"
                      onClick={() =>
                        store.updateObject(object.id, {
                          style: {
                            ...pObj.style,
                            innerColor: "#ffffff",
                            innerOpacity: 0.95,
                          },
                          flow: {
                            ...pObj.flow,
                            fillRatio: 1,
                            glow: true,
                            animated: true,
                            stateId: curStateId === "stopped" ? "running" : curStateId,
                            state: curStateId === "stopped" ? "运行" : pObj.flow.state,
                          },
                        } as Partial<SgueObject>)
                      }
                      className="cursor-pointer text-[10.5px] font-semibold text-sky-300 hover:underline"
                      title="一键恢复高对比纯白通透流光"
                    >
                      纯白高透
                    </button>
                  ) : null}
                </div>
                <input
                  type="color"
                  className="h-[38px] w-full cursor-pointer rounded-[9px] border border-[#283d59] bg-[#0b1525] p-1"
                  value={pObj.style.innerColor || "#ffffff"}
                  onChange={(e) => {
                    store.updateObject(object.id, {
                      style: { ...pObj.style, innerColor: e.target.value },
                    } as Partial<SgueObject>);
                  }}
                />
              </div>
            </div>

            <div className="mb-2.5 grid grid-cols-2 gap-2.5">
              <label className={NGX_LABEL_CLS}>
                <span>粗细</span>
                <input
                  type="number"
                  min={2}
                  max={48}
                  className={NGX_INPUT_CLS}
                  value={pObj.style.width}
                  onChange={(e) => {
                    const nextStyle = {
                      ...pObj.style,
                      width: Math.max(2, Number(e.target.value) || 8),
                    };
                    delete nextStyle.innerWidth;
                    store.updateObject(object.id, {
                      style: nextStyle,
                    } as Partial<SgueObject>);
                  }}
                />
              </label>
              <div className={NGX_LABEL_CLS}>
                <span>流向</span>
                <NgxSelect
                  value={pObj.flow.direction}
                  options={PIPE_DIRECTION_OPTIONS}
                  searchable={false}
                  onChange={(val) => {
                    store.updateObject(object.id, {
                      flow: { ...pObj.flow, direction: val as "forward" | "reverse" },
                    } as Partial<SgueObject>);
                  }}
                />
              </div>
            </div>

            <div className={NGX_LABEL_CLS}>
              <span>状态</span>
              <NgxSelect
                value={curStateId}
                options={PIPE_FLOW_STATE_OPTIONS}
                searchable={false}
                onChange={(val) => {
                  const stHit = SGUE_FLOW_STATES.find((s) => s.id === val);
                  const nextStateId = (stHit?.id ?? "running") as SguePipeObject["flow"]["stateId"];
                  const isRunning = nextStateId !== "stopped";
                  store.updateObject(object.id, {
                    flow: {
                      ...pObj.flow,
                      state: stHit?.label ?? "运行",
                      stateId: nextStateId,
                      glow: isRunning,
                      animated: isRunning,
                    },
                  } as Partial<SgueObject>);
                }}
              />
            </div>

            <div className="space-y-2.5 pt-0.5">
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]">
                <div className="flex items-center justify-between">
                  <span>流速</span>
                  <span className="font-mono text-sky-300">
                    {(pObj.flow.speed ?? 1).toFixed(2)}倍
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={300}
                  step={5}
                  value={Math.round((pObj.flow.speed ?? 1) * 100)}
                  onChange={(e) => {
                    store.updateObject(object.id, {
                      flow: {
                        ...pObj.flow,
                        speed: Number(e.target.value) / 100,
                        ...(isStaticMetal ? {} : { glow: true, animated: true }),
                      },
                    } as Partial<SgueObject>);
                  }}
                  className="h-1.5 w-full cursor-pointer accent-sky-400"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#9fb5d1]">
                <div className="flex items-center justify-between">
                  <span>拐角圆角</span>
                  <span className="font-mono text-sky-300">
                    {Math.round(pObj.style.cornerRadius ?? 16)}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={48}
                  step={2}
                  value={Math.min(48, Math.max(0, Math.round(pObj.style.cornerRadius ?? 16)))}
                  onChange={(e) => {
                    store.updateObject(object.id, {
                      style: {
                        ...pObj.style,
                        cornerRadius: Number(e.target.value),
                      },
                    } as Partial<SgueObject>);
                  }}
                  className="h-1.5 w-full cursor-pointer accent-sky-400"
                />
              </label>
            </div>
          </div>
        );
      })() : null}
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

  const selectedObjects = store.selection
    .map((id) => store.project.objects.find((o) => o.id === id))
    .filter((o): o is SgueObject => Boolean(o));
  const isMultiSelect = selectedObjects.length > 1;
  const tagCn = isMultiSelect ? "多选" : TAG_CN_MAP[target.tag] || target.tag;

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
          {isMultiSelect
            ? `已选 ${selectedObjects.length} 个图元`
            : target.object
              ? target.object.name || "选中元素"
              : "大屏配置"}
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
          selectedObjects={selectedObjects}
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
