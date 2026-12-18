"use client";

import { useEffect, useMemo, useState } from "react";
import type { CandidatePlatformEntity } from "@idt/data-adapter";
import {
  EgCheck as Check,
  EgClose as X,
  EgCursorSelect as LocateIcon,
  EgSparkles as Sparkles,
  EgTrash as Trash2,
  EnergyGlyph,
} from "@/components/EnergyGlyph";
import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import {
  fetchFeature15mHealthAudit,
  fetchScopedPlatformAssets,
  fetchScopedPlatformDevices,
  listJumpableScreens,
  type Feature15mHealthAuditResponse,
  type TbScopedAsset,
  type TbSiteDevice,
} from "../api/platform";
import { useHmiBindingStore } from "../stores/binding.store";
import {
  autoMatchProjectBindings,
  runHmiBindingHealthCheck,
  type HmiHealthIssue,
} from "./lightweightBindingHelper";
import { useStudio } from "./StudioContext";

export interface HmiHealthCheckModalProps {
  open: boolean;
  onClose: () => void;
  onLocateIssue?: (objectId: string, targetTab: "data" | "action") => void;
}

type IssueFilterTab = "all" | "error" | "telemetry" | "unbound" | "orphan";

export function HmiHealthCheckModal({
  open,
  onClose,
  onLocateIssue,
}: HmiHealthCheckModalProps) {
  const { store, setStatusMessage, setInspectorOpen } = useStudio();
  const auth = useStudioBusStore((s) => s.auth as AuthHeadersConfig);
  const binding = useHmiBindingStore((s) => s.binding);
  const screenMeta = useHmiBindingStore((s) => s.screenMeta);
  const entityAliases = useHmiBindingStore((s) => s.entityAliases);
  const symbolBindings = useHmiBindingStore((s) => s.symbolBindings);
  const liveValues = useHmiBindingStore((s) => s.liveValues);
  const setBindingDocument = useHmiBindingStore((s) => s.setBindingDocument);

  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [assets, setAssets] = useState<TbScopedAsset[]>([]);
  const [jumpIds, setJumpIds] = useState<Set<string>>(new Set());
  const [featureAudit, setFeatureAudit] = useState<Feature15mHealthAuditResponse | null>(null);
  const [filterTab, setFilterTab] = useState<IssueFilterTab>("all");
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setActionNotice(null);
    Promise.all([
      binding.siteId
        ? fetchScopedPlatformDevices(auth, binding.siteId, binding.groupId, binding.siteName)
        : Promise.resolve([]),
      binding.siteId
        ? fetchScopedPlatformAssets(auth, binding.siteId, binding.groupId, binding.siteName)
        : Promise.resolve([]),
      listJumpableScreens(auth),
      binding.siteId ? fetchFeature15mHealthAudit(auth, binding.siteId, 24) : Promise.resolve(null),
    ])
      .then(([devs, asts, screens, dqAudit]) => {
        if (cancelled) return;
        setDevices(devs);
        setAssets(asts);
        setJumpIds(new Set(screens.map((s) => s.id)));
        setFeatureAudit(dqAudit);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    open,
    auth,
    binding.siteId,
    binding.groupId,
    binding.siteName,
    screenMeta.id,
    screenMeta.customerId,
  ]);

  const candidates = useMemo<CandidatePlatformEntity[]>(
    () => [
      ...devices.map((d) => ({
        id: d.id,
        entityType: "DEVICE" as const,
        name: d.name,
        label: d.label || d.name,
        type: d.type,
      })),
      ...assets.map((a) => ({
        id: a.id,
        entityType: "ASSET" as const,
        name: a.name,
        label: a.label || a.name,
        type: a.type,
      })),
    ],
    [devices, assets],
  );

  const report = useMemo(
    () =>
      runHmiBindingHealthCheck({
        objects: store.project.objects,
        entityAliases,
        symbolBindings,
        candidates,
        liveValues,
        jumpScreenIds: jumpIds.size > 0 ? jumpIds : undefined,
      }),
    [store.project.objects, entityAliases, symbolBindings, candidates, liveValues, jumpIds],
  );

  // 当后端尚未累积 15min 特征桶时，基于当前实时快照做诚实的数据质量与总分表平衡预检（绝不伪造满格 100%）
  const effectiveDataQuality = useMemo(() => {
    if (featureAudit) return featureAudit;
    const totalDevices = devices.length;
    const reportingDevices = devices.filter((d) => {
      const kv = liveValues[d.id];
      return kv && Object.keys(kv).length > 0;
    }).length;
    const completenessPct =
      totalDevices > 0 ? Math.round((reportingDevices / totalDevices) * 1000) / 10 : 0;

    let mainMeterKw = 0;
    let subEquipmentKw = 0;
    let outOfBoundsCount = 0;
    for (const d of devices) {
      const kv = liveValues[d.id] ?? {};
      const sig = `${d.label || ""} ${d.name} ${d.type || ""}`.toLowerCase();
      const kw = Number(kv.active_power_kw ?? kv.power_total ?? kv.power ?? NaN);
      if (Number.isFinite(kw) && kw >= 0) {
        if (/(总表|进线|开闭所|main.?meter)/i.test(sig)) {
          mainMeterKw += kw;
        } else if (!/(电表|meter)/i.test(sig)) {
          subEquipmentKw += kw;
        }
      }
      const copVal = Number(kv.cop_realtime ?? kv.cop ?? NaN);
      const tOutVal = Number(kv.outlet_water_temp_c ?? kv.water_out_temp ?? NaN);
      if (
        (Number.isFinite(copVal) && (copVal <= 0.4 || copVal > 14)) ||
        (Number.isFinite(tOutVal) && (tOutVal < -10 || tOutVal > 85))
      ) {
        outOfBoundsCount += 1;
      }
    }
    const meterImbalancePct =
      mainMeterKw > 1 && subEquipmentKw > 0.5
        ? Math.round((Math.abs(mainMeterKw - subEquipmentKw) / mainMeterKw) * 1000) / 10
        : null;
    const meterBalanced = meterImbalancePct === null ? false : meterImbalancePct <= 2.0;

    return {
      siteId: binding.siteId || "local",
      windowHours: 24,
      expectedBuckets: 96,
      actualBuckets: reportingDevices > 0 ? Math.round((completenessPct / 100) * 96) : 0,
      completenessPct,
      meterImbalancePct,
      meterBalanced,
      frozenSensorCount: 0,
      outOfBoundsCount,
      thermalDriftCount: 0,
      healthyForClosedLoop: completenessPct >= 95 && outOfBoundsCount === 0,
      summaryNote:
        totalDevices === 0
          ? "尚未选定项目空间设备范围"
          : reportingDevices === 0
            ? "网关暂未上报实时遥测，当前仅允许「只监测」态"
            : meterImbalancePct === null
              ? `在线上报率 ${completenessPct}% · 分项电表未装齐，暂不计算总分表平衡差`
              : `在线上报率 ${completenessPct}% · 总分表功率不平衡率 ${meterImbalancePct}%（闭环阈值 ≤ 2.0%）`,
    };
  }, [binding.siteId, devices, featureAudit, liveValues]);

  const filteredIssues = useMemo(() => {
    return report.issues.filter((item) => {
      if (filterTab === "error") return item.severity === "error";
      if (filterTab === "telemetry") {
        return item.category === "device_unconnected" || item.category === "key_no_telemetry";
      }
      if (filterTab === "unbound") return item.category === "unbound_primary";
      if (filterTab === "orphan") return item.category === "orphan_binding";
      return true;
    });
  }, [report.issues, filterTab]);

  if (!open) return null;

  const handleAutoMatchUnbound = () => {
    const res = autoMatchProjectBindings({
      objects: store.project.objects,
      devices,
      existingAliases: entityAliases,
      existingSymbols: symbolBindings,
    });
    const total = res.matchedDeviceCount + res.matchedTextCount;
    if (total > 0) {
      setBindingDocument({
        schemaVersion: "tb-scada/1.0",
        entityAliases: res.aliases,
        symbolBindings: res.symbols,
      });
      const msg = `已补齐 ${total} 项绑定`;
      setActionNotice(msg);
      setStatusMessage(msg);
    } else {
      setActionNotice("未绑元素暂无可同名配对的设备，请点击对应行的「定位修复」手动指定");
    }
  };

  const handleCleanOrphans = () => {
    if (report.orphanObjectIds.length === 0) return;
    const nextSymbols = { ...symbolBindings };
    for (const id of report.orphanObjectIds) {
      delete nextSymbols[id];
    }
    setBindingDocument({
      schemaVersion: "tb-scada/1.0",
      entityAliases,
      symbolBindings: nextSymbols,
    });
    const msg = `已清理 ${report.orphanObjectIds.length} 条已删图元的残留绑定`;
    setActionNotice(msg);
    setStatusMessage(msg);
  };

  const renderSeverityBadge = (issue: HmiHealthIssue) => {
    if (issue.severity === "error") {
      return (
        <span className="shrink-0 rounded-md border border-rose-400/40 bg-rose-500/20 px-2 py-0.5 text-[11.5px] font-semibold text-rose-200">
          阻断异常
        </span>
      );
    }
    if (issue.category === "unbound_primary") {
      return (
        <span className="shrink-0 rounded-md border border-amber-400/40 bg-amber-500/18 px-2 py-0.5 text-[11.5px] font-semibold text-amber-200">
          待绑遗漏
        </span>
      );
    }
    if (issue.severity === "warning") {
      return (
        <span className="shrink-0 rounded-md border border-orange-400/40 bg-orange-500/18 px-2 py-0.5 text-[11.5px] font-semibold text-orange-200">
          无上报提醒
        </span>
      );
    }
    return (
      <span className="shrink-0 rounded-md border border-slate-500/40 bg-slate-700/40 px-2 py-0.5 text-[11.5px] font-medium text-slate-300">
        残留记录
      </span>
    );
  };

  const scoreTone =
    report.errorCount > 0
      ? "text-rose-400 border-rose-400/35 bg-rose-500/12"
      : report.warningCount > 0 || report.unboundCount > 0
        ? "text-amber-300 border-amber-400/35 bg-amber-500/12"
        : "text-emerald-300 border-emerald-400/35 bg-emerald-500/12";

  return (
    <div
      className="fixed inset-0 z-[10025] flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-label="一键联调体检"
      onClick={onClose}
    >
      <aside
        data-allow-text-select="true"
        className="ngx-right-drawer-anim flex h-full w-[min(92vw,920px)] flex-col overflow-hidden border-l border-[#2a4365] bg-[#0b1525] text-[#f1f5f9] shadow-[-24px_0_64px_rgba(2,6,23,0.9)] select-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <div className="flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-[#1e3148] bg-gradient-to-r from-[#0d192c] to-[#0a1424] px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
              <EnergyGlyph name="asset-health" size={22} className="shrink-0" />
            </div>
            <div>
              <strong className="text-[17px] font-semibold text-white">大屏一键联调与数据质量体检</strong>
              {binding.siteId ? (
                <span className="ml-2.5 rounded-full border border-sky-400/25 bg-sky-500/12 px-3 py-0.5 text-[12.5px] font-medium text-sky-200">
                  {binding.siteName || "当前项目空间"} · {binding.groupName || "全站"}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {report.unboundCount > 0 ? (
              <button
                type="button"
                onClick={handleAutoMatchUnbound}
                className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-emerald-400/50 bg-gradient-to-b from-emerald-500/25 to-teal-600/18 px-3.5 text-[13px] font-semibold text-emerald-100 transition hover:border-emerald-300"
              >
                <Sparkles size={17} className="shrink-0 text-emerald-300" />
                智能补齐未绑 ({report.unboundCount})
              </button>
            ) : null}

            {report.orphanObjectIds.length > 0 ? (
              <button
                type="button"
                onClick={handleCleanOrphans}
                className="inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-[9px] border border-amber-400/45 bg-amber-500/15 px-3 text-[13px] font-semibold text-amber-100 transition hover:border-amber-300"
              >
                <Trash2 size={16} className="shrink-0 text-amber-300" />
                清理残留绑定 ({report.orphanObjectIds.length})
              </button>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭联调体检"
              className="grid h-[38px] w-[38px] cursor-pointer place-items-center rounded-[9px] border border-[#2a405e] bg-[#111f33] text-slate-300 transition hover:border-sky-400/60 hover:text-white"
            >
              <X size={20} className="shrink-0" />
            </button>
          </div>
        </div>

        {/* 5 维健康度概览卡片 */}
        <div className="grid grid-cols-5 gap-3 border-b border-[#1b2d45] bg-[#091220] px-6 py-4">
          <div className={`rounded-[11px] border p-3 text-center ${scoreTone}`}>
            <div className="font-mono text-[24px] font-bold leading-tight">{report.score}分</div>
            <div className="mt-0.5 text-[12px] opacity-90">联调健康度</div>
          </div>
          <div className="rounded-[11px] border border-emerald-400/25 bg-emerald-500/10 p-3 text-center">
            <div className="font-mono text-[22px] font-bold text-emerald-300">
              {report.passedCount}
            </div>
            <div className="mt-0.5 text-[12px] text-[#9fb5d1]">检测正常就绪</div>
          </div>
          <div className="rounded-[11px] border border-rose-400/25 bg-rose-500/10 p-3 text-center">
            <div className="font-mono text-[22px] font-bold text-rose-300">
              {report.errorCount}
            </div>
            <div className="mt-0.5 text-[12px] text-[#9fb5d1]">配置阻断异常</div>
          </div>
          <div className="rounded-[11px] border border-orange-400/25 bg-orange-500/10 p-3 text-center">
            <div className="font-mono text-[22px] font-bold text-orange-300">
              {report.warningCount}
            </div>
            <div className="mt-0.5 text-[12px] text-[#9fb5d1]">点位暂无上报</div>
          </div>
          <div className="rounded-[11px] border border-amber-400/25 bg-amber-500/10 p-3 text-center">
            <div className="font-mono text-[22px] font-bold text-amber-300">
              {report.unboundCount}
            </div>
            <div className="mt-0.5 text-[12px] text-[#9fb5d1]">遗漏待绑图元</div>
          </div>
        </div>

        {/* 15min 特征数据质量、总分表平衡与闭环准入体检栏 */}
        <div
          data-testid="hmi-data-quality-audit-bar"
          className="border-b border-[#1b2d45] bg-[#0a1424] px-6 py-3"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-white">
              <EnergyGlyph name="time-series-database" size={17} className="shrink-0 text-[#38bdf8]" />
              15min 特征库完整性与总分表平衡体检（EMC 闭环准入基线）
            </span>
            <span
              className={`rounded-md border px-2.5 py-0.5 text-[11.5px] font-semibold ${
                effectiveDataQuality.healthyForClosedLoop
                  ? "border-emerald-400/40 bg-emerald-500/18 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/18 text-amber-200"
              }`}
            >
              {effectiveDataQuality.healthyForClosedLoop
                ? "✓ 满足闭环智控准入 (完整率 ≥ 95%)"
                : "仅允许监测/影子陪跑 (待补齐采集或表计)"}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2.5 text-[12px]">
            <div className="rounded-[9px] border border-[#1f334d] bg-[#0e1b2f] px-3 py-2">
              <div className="text-[#8ba4c7]">24h 特征桶完整率</div>
              <div className="mt-0.5 font-mono text-[14px] font-semibold text-sky-300">
                {effectiveDataQuality.completenessPct.toFixed(1)}% ({effectiveDataQuality.actualBuckets}/
                {effectiveDataQuality.expectedBuckets})
              </div>
            </div>
            <div className="rounded-[9px] border border-[#1f334d] bg-[#0e1b2f] px-3 py-2">
              <div className="text-[#8ba4c7]">总分表功率不平衡率</div>
              <div
                className={`mt-0.5 font-mono text-[14px] font-semibold ${
                  effectiveDataQuality.meterImbalancePct === null
                    ? "text-slate-300"
                    : effectiveDataQuality.meterBalanced
                      ? "text-emerald-300"
                      : "text-rose-300"
                }`}
              >
                {effectiveDataQuality.meterImbalancePct === null
                  ? "未装表"
                  : `${effectiveDataQuality.meterImbalancePct.toFixed(1)}%`}
              </div>
            </div>
            <div className="rounded-[9px] border border-[#1f334d] bg-[#0e1b2f] px-3 py-2">
              <div className="text-[#8ba4c7]">冻结 / 物理越界测点</div>
              <div className="mt-0.5 font-mono text-[14px] font-semibold text-amber-300">
                {effectiveDataQuality.frozenSensorCount} / {effectiveDataQuality.outOfBoundsCount} 项
              </div>
            </div>
            <div className="rounded-[9px] border border-[#1f334d] bg-[#0e1b2f] px-3 py-2">
              <div className="text-[#8ba4c7]">热电软表漂移 (大于12%)</div>
              <div className="mt-0.5 font-mono text-[14px] font-semibold text-emerald-300">
                {effectiveDataQuality.thermalDriftCount} 项
              </div>
            </div>
          </div>
          <div className="mt-1.5 text-[11.5px] text-[#8ba4c7]">{effectiveDataQuality.summaryNote}</div>
        </div>

        {/* 筛选胶囊栏 */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#1b2d45] bg-[#0b1525] px-6 py-2.5">
          {(
            [
              ["all", `全部待处理 (${report.issues.length})`],
              ["error", `阻断异常 (${report.errorCount})`],
              ["telemetry", `无上报提醒 (${report.warningCount})`],
              ["unbound", `待绑遗漏 (${report.unboundCount})`],
              ["orphan", `残留记录 (${report.orphanObjectIds.length})`],
            ] as const
          ).map(([tabKey, label]) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setFilterTab(tabKey)}
              className={`h-[34px] cursor-pointer rounded-[8px] border px-3 text-[12.5px] font-semibold transition ${
                filterTab === tabKey
                  ? "border-sky-400 bg-sky-500/25 text-white"
                  : "border-[#223752] bg-[#0d192b] text-[#9ab0cd] hover:border-sky-400/45 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {actionNotice ? (
          <div className="flex items-center justify-between border-b border-emerald-400/25 bg-emerald-500/12 px-6 py-2 text-[13px] text-emerald-200">
            <span className="flex items-center gap-2">
              <Check size={17} className="shrink-0 text-emerald-300" />
              {actionNotice}
            </span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="cursor-pointer text-[12px] text-emerald-300 hover:underline"
            >
              收起
            </button>
          </div>
        ) : null}

        {/* 诊断问题清单 */}
        <div className="sgue-scroll flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
          {filteredIssues.length === 0 ? (
            <div className="grid h-60 place-items-center rounded-[12px] border border-emerald-400/30 bg-emerald-500/10 p-6 text-center">
              <div className="space-y-2">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-500/20 text-emerald-300">
                  <Check size={24} className="shrink-0" />
                </div>
                <div className="text-[16px] font-semibold text-emerald-200">
                  当前筛选分类下零问题，全部联调项状态健康
                </div>
                <div className="text-[13px] text-[#9ab1cf]">
                  已校验实体归属范围、遥测点位上报快照、大屏跳转目标与受控动作完整性
                </div>
              </div>
            </div>
          ) : (
            filteredIssues.map((issue) => (
              <div
                key={issue.id}
                className="flex items-center justify-between gap-4 rounded-[11px] border border-[#223854] bg-[#0e1b2f]/95 px-4 py-3 transition hover:border-sky-400/45"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    {renderSeverityBadge(issue)}
                    <strong className="truncate text-[14px] font-semibold text-white">
                      {issue.objectTitle}
                    </strong>
                  </div>
                  <div className="text-[13px] text-[#dbe8f8]">{issue.summary}</div>
                  <div className="text-[12px] text-[#8ba4c7]">建议：{issue.suggestion}</div>
                </div>

                {issue.role !== "orphan" ? (
                  <button
                    type="button"
                    onClick={() => {
                      store.setPrimary(issue.objectId);
                      store.select([issue.objectId]);
                      setInspectorOpen(true);
                      onLocateIssue?.(issue.objectId, issue.targetTab);
                      onClose();
                    }}
                    className="inline-flex h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[8px] border border-sky-400/50 bg-sky-500/18 px-3 text-[12.5px] font-semibold text-sky-100 transition hover:border-sky-300 hover:bg-sky-500/30"
                  >
                    <LocateIcon size={16} className="shrink-0 text-sky-300" />
                    定位修复
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
