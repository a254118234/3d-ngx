"use client";

import { TbInput } from "@/components/TbFields";
import { useMemo, useState } from "react";
import type { SgueGroupObject, SgueObject } from "@idt/hmi-core/model";
import {
  EgChevronDown as ChevronDown,
  EgLayers as Layers,
  EgPanelLeftClose as PanelLeftClose,
  EgSearch as Search,
  EnergyGlyph,
} from "@/components/EnergyGlyph";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  classifyHmiObjectRole,
  extractObjectRawText,
  formatHmiObjectDisplayName,
  isPrimaryBindableTarget,
  isUnboundPendingObject,
  runHmiBindingHealthCheck,
  type HmiBindableRole,
} from "./lightweightBindingHelper";
import { useStudio } from "./StudioContext";

export interface HmiElementTreePanelProps {
  open: boolean;
  onToggleOpen: (next: boolean) => void;
  onSelectAndLocate: (objectId: string) => void;
  onOpenSummaryModal?: () => void;
}

type TreeStatusFilter = "all" | "pending" | "bound" | "issue";

interface TreeBranchNode {
  id: string;
  label: string;
  glyph: string;
  defaultExpanded: boolean;
  items: SgueObject[];
}

function getRoleGlyph(role: HmiBindableRole): string {
  switch (role) {
    case "device":
      return "scada";
    case "pipe":
      return "pipe-flow";
    case "numeric_text":
      return "dashboard-kpi";
    case "level_anim":
    case "flow_anim":
      return "telemetry-stream";
    case "button_ui":
      return "power";
    default:
      return "layers";
  }
}

export function HmiElementTreePanel({
  open,
  onToggleOpen,
  onSelectAndLocate,
  onOpenSummaryModal,
}: HmiElementTreePanelProps) {
  const { store } = useStudio();
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TreeStatusFilter>("all");
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({
    "cat-device": true,
    "cat-card": true,
    "cat-pipe": true,
    "cat-anim": true,
    "cat-decorative": false,
  });

  const objects = store.project.objects;
  const selectedSet = useMemo(() => new Set(store.selection), [store.selection]);

  // 实时计算异常集合，与「绑定总表与体检」保持同一份体检口径
  const issueObjectIds = useMemo(() => {
    const report = runHmiBindingHealthCheck({
      objects,
      entityAliases,
      symbolBindings,
      candidates: [],
      liveValues,
    });
    const map = new Map<string, "error" | "warning">();
    for (const iss of report.issues) {
      if (!iss.objectId || iss.severity === "info") continue;
      const cur = map.get(iss.objectId);
      if (iss.severity === "error" || !cur) {
        map.set(iss.objectId, iss.severity);
      }
    }
    return map;
  }, [objects, entityAliases, symbolBindings, liveValues]);

  // 统计口径（统一已绑、待绑、异常）
  const stats = useMemo(() => {
    let total = 0;
    let bound = 0;
    let pending = 0;
    let issue = 0;
    for (const obj of objects) {
      if (obj.hidden || obj.kind === "group") continue;
      total += 1;
      const isBound = Boolean(symbolBindings[obj.id]?.targetDevice?.entityAliasId);
      if (isBound) bound += 1;
      else if (isUnboundPendingObject(obj, symbolBindings)) pending += 1;
      if (issueObjectIds.has(obj.id)) issue += 1;
    }
    return { total, bound, pending, issue };
  }, [objects, symbolBindings, issueObjectIds]);

  // 构建真实树形结构：Ctrl+G 编组作为子目录，其余按工艺角色归组
  const treeBranches = useMemo<TreeBranchNode[]>(() => {
    const q = query.trim().toLowerCase();
    const matchesFilter = (obj: SgueObject) => {
      if (obj.hidden || obj.kind === "group") return false;
      const sym = symbolBindings[obj.id];
      const isBound = Boolean(sym?.targetDevice?.entityAliasId);
      const isPending = isUnboundPendingObject(obj, symbolBindings);
      const hasIssue = issueObjectIds.has(obj.id);
      if (filter === "bound" && !isBound) return false;
      if (filter === "pending" && !isPending) return false;
      if (filter === "issue" && !hasIssue) return false;
      if (q) {
        const displayLbl = formatHmiObjectDisplayName(obj, objects);
        const hay = `${displayLbl} ${obj.name || ""} ${obj.id} ${extractObjectRawText(obj)} ${sym?.targetDevice?.label || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    };

    const byId = new Map(objects.map((o) => [o.id, o]));
    const groupedMemberIds = new Set<string>();
    const groupBranches: TreeBranchNode[] = [];

    for (const obj of objects) {
      if (obj.kind !== "group") continue;
      const g = obj as SgueGroupObject;
      const members = (g.children ?? [])
        .map((mid: string) => byId.get(mid))
        .filter((m): m is SgueObject => Boolean(m));
      for (const m of members) groupedMemberIds.add(m.id);
      const filteredMembers = members.filter(matchesFilter);
      if (filteredMembers.length > 0) {
        groupBranches.push({
          id: `grp-${g.id}`,
          label: g.name || `组合 (${members.length})`,
          glyph: "layers",
          defaultExpanded: true,
          items: filteredMembers,
        });
      }
    }

    const deviceItems: SgueObject[] = [];
    const cardItems: SgueObject[] = [];
    const pipeItems: SgueObject[] = [];
    const animItems: SgueObject[] = [];
    const decorItems: SgueObject[] = [];

    for (const obj of objects) {
      if (obj.kind === "group" || groupedMemberIds.has(obj.id)) continue;
      if (!matchesFilter(obj)) continue;
      const role = classifyHmiObjectRole(obj);
      if (role === "device") deviceItems.push(obj);
      else if (role === "pipe") pipeItems.push(obj);
      else if (role === "flow_anim" || role === "level_anim") animItems.push(obj);
      else if (role === "decorative") decorItems.push(obj);
      else cardItems.push(obj);
    }

    const branches: TreeBranchNode[] = [...groupBranches];
    if (deviceItems.length > 0) {
      branches.push({ id: "cat-device", label: "工艺设备", glyph: "scada", defaultExpanded: true, items: deviceItems });
    }
    if (cardItems.length > 0) {
      branches.push({
        id: "cat-card",
        label: "数据卡片与标签",
        glyph: "dashboard-kpi",
        defaultExpanded: true,
        items: cardItems,
      });
    }
    if (pipeItems.length > 0) {
      branches.push({ id: "cat-pipe", label: "工艺管线", glyph: "pipe-flow", defaultExpanded: true, items: pipeItems });
    }
    if (animItems.length > 0) {
      branches.push({
        id: "cat-anim",
        label: "动态特效",
        glyph: "telemetry-stream",
        defaultExpanded: true,
        items: animItems,
      });
    }
    if (decorItems.length > 0) {
      branches.push({
        id: "cat-decorative",
        label: "装饰与底图",
        glyph: "layers",
        defaultExpanded: false,
        items: decorItems,
      });
    }
    return branches;
  }, [objects, symbolBindings, issueObjectIds, filter, query]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        className="absolute top-[50px] left-3 z-20 inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-sky-400/40 bg-[#0b1729]/92 px-3 text-[12px] font-semibold text-sky-100 shadow-[0_6px_18px_rgba(2,6,23,0.48)] backdrop-blur transition hover:border-sky-300 hover:bg-[#10233d]"
        title="展开左侧画布元素树"
      >
        <Layers size={15} className="shrink-0 text-sky-300" />
        <span>元素树</span>
        <span className="rounded-full bg-sky-500/20 px-1.5 py-0.2 font-mono text-[11px] text-sky-200">
          {stats.total}
        </span>
        {stats.pending > 0 ? (
          <span className="h-2 w-2 rounded-full bg-amber-400" title={`还有 ${stats.pending} 项待绑`} />
        ) : null}
      </button>
    );
  }

  return (
    <aside
      aria-label="画布元素树"
      className="flex h-full w-[264px] shrink-0 flex-col border-r border-sgue-line-2 bg-[#0a1424]/98 text-sgue-fg select-none"
    >
      <div className="flex h-[39px] shrink-0 items-center justify-between border-b border-sgue-line-6 bg-sgue-canvas-head px-3">
        <div className="flex items-center gap-1.5">
          <Layers size={15} className="shrink-0 text-sky-400" />
          <strong className="text-[12.5px] font-semibold text-white">元素树</strong>
          <span className="rounded-full bg-sky-500/18 px-1.5 py-0.2 font-mono text-[11px] text-sky-200">
            {stats.total}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onToggleOpen(false)}
          className="grid h-7 w-7 cursor-pointer place-items-center rounded-[7px] border border-transparent text-[#8ba5c7] transition hover:border-sky-400/40 hover:bg-[#14253e] hover:text-white"
          title="隐藏左侧元素树"
          aria-label="隐藏左侧元素树"
        >
          <PanelLeftClose size={16} />
        </button>
      </div>

      {/* 搜索 + 统一状态筛选（已绑 / 待绑 / 异常整合在同一棵树） */}
      <div className="space-y-2 border-b border-[#1c304b] p-2.5">
        <div className="flex h-[32px] items-center gap-1.5 rounded-[8px] border border-[#243b59] bg-[#08101e] px-2.5 text-[#7f9bc0] focus-within:border-sky-400">
          <Search size={14} className="shrink-0" />
          <TbInput
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索元素名称或已绑设备..."
            className="w-full min-w-0 border-0 bg-transparent text-[12px] text-white outline-none placeholder:text-[#5d779a]"
          />
        </div>

        <div className="grid grid-cols-4 gap-1 rounded-[8px] border border-[#1f3451] bg-[#07101d] p-0.5 text-[11px]">
          {([
            ["all", `全部`, stats.total],
            ["pending", `待绑`, stats.pending],
            ["bound", `已绑`, stats.bound],
            ["issue", `异常`, stats.issue],
          ] as const).map(([key, lbl, cnt]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`flex h-[25px] cursor-pointer items-center justify-center gap-0.5 rounded-[6px] font-medium transition ${
                filter === key
                  ? "bg-sky-500/28 text-white"
                  : "text-[#8ea8cb] hover:text-white"
              }`}
            >
              <span>{lbl}</span>
              <span className="font-mono text-[10px] opacity-80">{cnt}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 树形目录 */}
      <div className="sgue-scroll min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {treeBranches.length === 0 ? (
          <div className="py-8 text-center text-[12px] text-[#7c95b6]">
            {objects.length === 0 ? "导入组态画面后显示元素树" : "当前筛选条件下无匹配元素"}
          </div>
        ) : (
          <div className="space-y-1.5">
            {treeBranches.map((branch) => {
              const isOpen =
                query.trim().length > 0 || filter !== "all"
                  ? true
                  : (expandedMap[branch.id] ?? branch.defaultExpanded);
              return (
                <div key={branch.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedMap((prev) => ({
                        ...prev,
                        [branch.id]: !(prev[branch.id] ?? branch.defaultExpanded),
                      }))
                    }
                    className="flex h-[30px] w-full cursor-pointer items-center gap-1.5 rounded-[7px] px-1.5 text-left text-[12px] font-semibold text-[#cfe0f5] transition hover:bg-[#13243c]"
                  >
                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-[#7d99bd] transition-transform ${isOpen ? "" : "-rotate-90"}`}
                    />
                    <EnergyGlyph name={branch.glyph} size={15} className="shrink-0 text-sky-400" />
                    <span className="min-w-0 flex-1 truncate">{branch.label}</span>
                    <span className="font-mono text-[10.5px] text-[#7c95b6]">{branch.items.length}</span>
                  </button>

                  {isOpen ? (
                    <div className="mt-0.5 ml-3 space-y-0.5 border-l border-[#1f3451] pl-2">
                      {branch.items.map((item) => {
                        const sym = symbolBindings[item.id];
                        const isBound = Boolean(sym?.targetDevice?.entityAliasId);
                        const isSelected = selectedSet.has(item.id);
                        const issueSev = issueObjectIds.get(item.id);
                        const role = classifyHmiObjectRole(item);
                        const displayTitle =
                          formatHmiObjectDisplayName(item, objects) || "未命名图元";
                        const boundTarget = sym?.targetDevice?.label;

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onSelectAndLocate(item.id)}
                            className={`group flex w-full cursor-pointer items-center gap-1.5 rounded-[7px] px-2 py-1.5 text-left transition ${
                              isSelected
                                ? "border border-sky-400/65 bg-sky-500/22 text-white shadow-[0_0_10px_rgba(56,189,248,0.18)]"
                                : "border border-transparent text-[#bdd0e8] hover:border-[#243c5c] hover:bg-[#112138] hover:text-white"
                            }`}
                          >
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                issueSev === "error"
                                  ? "bg-rose-400 shadow-[0_0_6px_#fb7185]"
                                  : issueSev === "warning"
                                    ? "bg-amber-400"
                                    : isBound
                                      ? "bg-emerald-400"
                                      : isPrimaryBindableTarget(item)
                                        ? "bg-amber-400/85"
                                        : "bg-slate-600"
                              }`}
                              title={
                                issueSev
                                  ? "存在体检异常"
                                  : isBound
                                    ? "已绑定"
                                    : isPrimaryBindableTarget(item)
                                      ? "待绑定"
                                      : "辅助图元"
                              }
                            />
                            <EnergyGlyph
                              name={getRoleGlyph(role)}
                              size={14}
                              className="shrink-0 text-[#7fa4ce] group-hover:text-sky-300"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12px] font-medium leading-tight">
                                {displayTitle}
                              </div>
                              {boundTarget ? (
                                <div className="mt-0.5 truncate text-[10.5px] text-emerald-300/85">
                                  → {boundTarget}
                                </div>
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {onOpenSummaryModal ? (
        <div className="shrink-0 border-t border-[#1c304b] p-2">
          <button
            type="button"
            onClick={onOpenSummaryModal}
            className="flex h-[32px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-sky-400/35 bg-sky-500/12 text-[12px] font-semibold text-sky-200 transition hover:border-sky-300 hover:bg-sky-500/22"
          >
            <EnergyGlyph name="audit-trail" size={15} className="shrink-0 text-sky-300" />
            打开总表与体检{stats.issue > 0 ? `（${stats.issue} 异常）` : ""}
          </button>
        </div>
      ) : null}
    </aside>
  );
}
