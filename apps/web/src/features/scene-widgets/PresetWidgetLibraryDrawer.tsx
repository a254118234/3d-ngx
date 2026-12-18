import { Button, Drawer, Input, Space, Tag, message } from "antd";
import { useMemo, useState } from "react";
import {
  EMPTY_WIDGET_LAYOUT,
  formatPlatformDeviceName,
  placeNewWidget,
  withWidgetLayout,
  type SceneWidget,
  type SceneWidgetLayout,
  type SceneWidgetScope,
} from "@idt/data-adapter";
import type { Device, SceneDocument } from "@idt/shared-types";

export type PresetWidgetCategory =
  | "all"
  | "hydronics"
  | "compressor"
  | "cluster"
  | "energy"
  | "control";

interface PresetBuildContext {
  siteId: string;
  siteName: string;
  siteScope: SceneWidgetScope;
  unitFilter: string;
  leadHp?: Device;
  standbyHp?: Device;
  leadPump?: Device;
  leadMeter?: Device;
  leadEnv?: Device;
}

export interface PresetWidgetLibraryEntry {
  id: string;
  category: Exclude<PresetWidgetCategory, "all">;
  categoryLabel: string;
  widgetType: string;
  title: string;
  subtitle: string;
  docRef?: string;
  description: string;
  defaultSize: { w: number; h: number };
  preferredZone?: "left" | "right" | "bottom";
  build: (ctx: PresetBuildContext) => Partial<SceneWidget>;
}

const CATEGORY_TABS: Array<{ key: PresetWidgetCategory; label: string }> = [
  { key: "all", label: "全部微件" },
  { key: "hydronics", label: "水力与防冻" },
  { key: "compressor", label: "压缩机与驱动" },
  { key: "cluster", label: "群控与队列" },
  { key: "energy", label: "能耗与碳排" },
  { key: "control", label: "控台与告警" },
];

export const PRESET_SCENE_WIDGET_LIBRARY: ReadonlyArray<PresetWidgetLibraryEntry> = [
  {
    id: "lib-hydronic-delta-t",
    category: "hydronics",
    categoryLabel: "水力与防冻",
    widgetType: "metric-card",
    title: "板换水力温差 ΔT (2.8~8℃)",
    subtitle: "PLATE HX HYDRONICS",
    docRef: "手册 §4 / §18.1",
    description: "实时监测主模块板式换热器进出水温差 ΔT（标准包络 2.8~8.0℃）、30008 出水温度与水侧压降（40~85kPa）。",
    defaultSize: { w: 20.2, h: 20.5 },
    preferredZone: "left",
    build: ({ leadHp }) => ({
      slots: leadHp
        ? [
            { key: "main", label: "主模块换热温差 ΔT", telemetryKey: "water_delta_t_c", unit: "℃", deviceId: leadHp.id },
            { key: "left", label: "出水 30008", telemetryKey: "water_out_temp", unit: "℃", deviceId: leadHp.id },
            { key: "right", label: "水压降(40~85)", telemetryKey: "water_pressure_drop_kpa", unit: "kPa", deviceId: leadHp.id },
          ]
        : [
            { key: "main", label: "主模块换热温差 ΔT", telemetryKey: "water_delta_t_c", unit: "℃" },
            { key: "left", label: "出水 30008", telemetryKey: "water_out_temp", unit: "℃" },
            { key: "right", label: "水压降(40~85)", telemetryKey: "water_pressure_drop_kpa", unit: "kPa" },
          ],
    }),
  },
  {
    id: "lib-glycol-antifreeze",
    category: "hydronics",
    categoryLabel: "水力与防冻",
    widgetType: "metric-card",
    title: "冬季乙二醇防冻与水泵联锁",
    subtitle: "GLYCOL ANTIFREEZE §8.6",
    docRef: "手册 §8.6 / WT787",
    description: "联动项目空间 SERVER_SCOPE 乙二醇质量浓度属性、防冻安全裕度（≥10K）及立式离心循环泵变频频率。",
    defaultSize: { w: 20.2, h: 19.5 },
    preferredZone: "left",
    build: ({ siteId, leadHp, leadPump }) => ({
      slots: [
        {
          key: "main",
          label: "防冻安全裕度(≥10K)",
          telemetryKey: "antifreeze_margin_c",
          unit: "K",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "left",
          label: "乙二醇浓度",
          assetId: siteId,
          attributeKey: "glycolConcentrationPct",
          attributeScope: "SERVER_SCOPE",
          unit: "%",
        },
        {
          key: "right",
          label: "循环泵频率",
          telemetryKey: "pump_freq",
          unit: "Hz",
          ...(leadPump ? { deviceId: leadPump.id } : {}),
        },
      ],
    }),
  },
  {
    id: "lib-hydronic-header-kpi",
    category: "hydronics",
    categoryLabel: "水力与防冻",
    widgetType: "metric-card",
    title: "院区冷热源总功率与干管水温",
    subtitle: "SUPPLY & RETURN",
    docRef: "手册 §17 30007/30008",
    description: "按项目空间范围动态聚合热泵群总电功率（sum）以及干管供水均温、回水均温（avg），零设备 UUID 硬编码。",
    defaultSize: { w: 20.2, h: 20.5 },
    preferredZone: "left",
    build: ({ siteScope, unitFilter }) => ({
      scope: siteScope,
      filterText: unitFilter,
      slots: [
        { key: "main", label: "热泵群总功率", telemetryKey: "power_total", unit: "kW", aggregate: "sum" },
        { key: "left", label: "供水均温", telemetryKey: "water_out_temp", unit: "℃", aggregate: "avg" },
        { key: "right", label: "回水均温", telemetryKey: "water_in_temp", unit: "℃", aggregate: "avg" },
      ],
    }),
  },
  {
    id: "lib-water-dual-trend",
    category: "hydronics",
    categoryLabel: "水力与防冻",
    widgetType: "trend-chart",
    title: "板换进出水温度双曲线趋势",
    subtitle: "30007 / 30008 TEMP",
    docRef: "Modbus 30007/30008",
    description: "同屏对比主模块出水温度（30008）与进水温度（30007）实时波动曲线，直观辨识换热温差收敛过程。",
    defaultSize: { w: 25.6, h: 18.0 },
    preferredZone: "bottom",
    build: ({ leadHp }) => ({
      slots: [
        {
          key: "series-0",
          label: "出水温度 30008",
          telemetryKey: "water_out_temp",
          unit: "℃",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "series-1",
          label: "进水温度 30007",
          telemetryKey: "water_in_temp",
          unit: "℃",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
      ],
    }),
  },
  {
    id: "lib-scroll-refrigerant",
    category: "compressor",
    categoryLabel: "压缩机与驱动",
    widgetType: "metric-card",
    title: "R410A 涡旋压缩机冷媒回路",
    subtitle: "SCROLL COMPRESSOR",
    docRef: "手册 §18.1 SW754/RT823",
    description: "监控 R410A 涡旋压缩机排气温度（≤96℃ 预警线）、高压排气压力（≤4200kPa）与低压吸气压力。",
    defaultSize: { w: 20.2, h: 20.0 },
    preferredZone: "right",
    build: ({ leadHp }) => ({
      slots: [
        {
          key: "main",
          label: "排气温度(≤96℃)",
          telemetryKey: "discharge_temp_c",
          unit: "℃",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "left",
          label: "高压(≤4200)",
          telemetryKey: "discharge_pressure_kpa",
          unit: "kPa",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "right",
          label: "低压吸气",
          telemetryKey: "suction_pressure_kpa",
          unit: "kPa",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
      ],
    }),
  },
  {
    id: "lib-vfd-ipm-power",
    category: "compressor",
    categoryLabel: "压缩机与驱动",
    widgetType: "metric-card",
    title: "变频驱动 IPM 与电源对称度",
    subtitle: "VFD & POWER <2%",
    docRef: "手册 §5.2 / VF115",
    description: "跟踪变频器 IPM 模块温升（≤98℃）、直流母线电压（460~680V）及三相供电电压不平衡度（手册要求 <2%）。",
    defaultSize: { w: 20.2, h: 19.5 },
    preferredZone: "right",
    build: ({ leadHp }) => ({
      slots: [
        {
          key: "main",
          label: "变频器 IPM 温升(≤98℃)",
          telemetryKey: "ipm_temp_c",
          unit: "℃",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "left",
          label: "直流母线电压",
          telemetryKey: "dc_bus_voltage_v",
          unit: "V",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "right",
          label: "三相不平衡",
          telemetryKey: "voltage_unbalance_pct",
          unit: "%",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
      ],
    }),
  },
  {
    id: "lib-discharge-ipm-trend",
    category: "compressor",
    categoryLabel: "压缩机与驱动",
    widgetType: "trend-chart",
    title: "压缩机排气与变频 IPM 温升趋势",
    subtitle: "DISCHARGE & IPM TEMP",
    docRef: "手册 §18.1 RT823/VF115",
    description: "双曲线跟踪涡旋压缩机排气温度与变频器 IPM 功率模块温度，提前预警高温降频风险。",
    defaultSize: { w: 25.6, h: 18.0 },
    preferredZone: "bottom",
    build: ({ leadHp }) => ({
      slots: [
        {
          key: "series-0",
          label: "排气温度",
          telemetryKey: "discharge_temp_c",
          unit: "℃",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
        {
          key: "series-1",
          label: "IPM 模块温度",
          telemetryKey: "ipm_temp_c",
          unit: "℃",
          ...(leadHp ? { deviceId: leadHp.id } : {}),
        },
      ],
    }),
  },
  {
    id: "lib-plant-summary",
    category: "cluster",
    categoryLabel: "群控与队列",
    widgetType: "summary-card",
    title: "全院冷热源设备运行态势",
    subtitle: "PLANT STATUS",
    description: "自动统计当前项目空间下全部热泵模块机、循环水泵与计量表计的在线、运行、待机与故障台数。",
    defaultSize: { w: 20.2, h: 16.5 },
    preferredZone: "left",
    build: ({ siteScope }) => ({
      scope: siteScope,
    }),
  },
  {
    id: "lib-module-queue",
    category: "cluster",
    categoryLabel: "群控与队列",
    widgetType: "device-list",
    title: "1#~9# 模块机状态与开度队列",
    subtitle: "MODULE DISPATCH",
    docRef: "HMI Schema 联动",
    description: "逐台列出 1#~9# 模块机出水温度、加载率进度条与启停状态灯，点击行可联动聚焦三维模型对应机柜。",
    defaultSize: { w: 20.2, h: 36.0 },
    preferredZone: "left",
    build: ({ siteScope, unitFilter }) => ({
      scope: siteScope,
      filterText: unitFilter,
      slots: [
        { key: "value", label: "出水", telemetryKey: "water_out_temp", unit: "℃" },
        { key: "opening", label: "负荷", telemetryKey: "load_rate", unit: "%", render: "bar", barMax: 100 },
        { key: "state", label: "运行", telemetryKey: "sys_run_state", displayType: "boolean" },
      ],
    }),
  },
  {
    id: "lib-load-gauge-ring",
    category: "cluster",
    categoryLabel: "群控与队列",
    widgetType: "gauge-ring",
    title: "群控平均负荷率环形仪表",
    subtitle: "LOAD RATIO",
    docRef: "Modbus 30010",
    description: "聚合 1#~9# 模块机平均加载容量百分比（0~100% 渐变刻度圆环），直观衡量机群出力裕度。",
    defaultSize: { w: 20.2, h: 20.5 },
    preferredZone: "right",
    build: ({ siteScope, unitFilter }) => ({
      scope: siteScope,
      filterText: unitFilter,
      slots: [
        { key: "value", label: "平均加载率", telemetryKey: "load_rate", unit: "%", aggregate: "avg" },
        { key: "max", label: "额定满载", constant: 100, unit: "%" },
      ],
    }),
  },
  {
    id: "lib-module-capacity-bar",
    category: "cluster",
    categoryLabel: "群控与队列",
    widgetType: "bar-compare",
    title: "1#~9# 模块机加载容量对比 (30010)",
    subtitle: "CAPACITY %",
    docRef: "Modbus 30010",
    description: "横向对比全部模块机的实时加载容量百分比，检验群控轮值均衡策略与主备投切效果。",
    defaultSize: { w: 25.8, h: 18.0 },
    preferredZone: "bottom",
    build: ({ siteScope, unitFilter }) => ({
      scope: siteScope,
      filterText: unitFilter,
      slots: [{ key: "load", label: "加载容量", telemetryKey: "load_rate", unit: "%" }],
    }),
  },
  {
    id: "lib-module-power-bar",
    category: "cluster",
    categoryLabel: "群控与队列",
    widgetType: "bar-compare",
    title: "模块机实时电功率均衡对比",
    subtitle: "UNIT POWER BALANCE",
    description: "横向对比 1#~9# 模块机各自实时电功率（kW），快速定位出力异常或低效偏载单机。",
    defaultSize: { w: 25.8, h: 18.0 },
    preferredZone: "bottom",
    build: ({ siteScope, unitFilter }) => ({
      scope: siteScope,
      filterText: unitFilter,
      slots: [{ key: "load", label: "实时功率", telemetryKey: "power_total", unit: "kW" }],
    }),
  },
  {
    id: "lib-cluster-power-trend",
    category: "cluster",
    categoryLabel: "群控与队列",
    widgetType: "trend-chart",
    title: "热泵群控实时总功率趋势",
    subtitle: "CLUSTER POWER TREND",
    description: "按项目空间范围实时汇总全部运行热泵总电功率时间序列曲线，展示全院冷热负荷随时间演化。",
    defaultSize: { w: 25.6, h: 18.0 },
    preferredZone: "bottom",
    build: ({ siteScope, unitFilter }) => ({
      scope: siteScope,
      filterText: unitFilter,
      slots: [{ key: "series-0", label: "群控总功率", telemetryKey: "power_total", unit: "kW", aggregate: "sum" }],
    }),
  },
  {
    id: "lib-inlet-ambient-kpi",
    category: "energy",
    categoryLabel: "能耗与碳排",
    widgetType: "metric-card",
    title: "项目空间总进线负荷与室外环境",
    subtitle: "INLET & AMBIENT",
    description: "融合总进线智能电表有功功率、室外气象干球温度与项目空间乙二醇防冻配比三项关键运行边界指标。",
    defaultSize: { w: 20.2, h: 20.0 },
    preferredZone: "right",
    build: ({ siteId, leadMeter, leadEnv }) => ({
      slots: [
        {
          key: "main",
          label: "总进线有功功率",
          telemetryKey: "active_power_kw",
          unit: "kW",
          ...(leadMeter ? { deviceId: leadMeter.id } : {}),
        },
        {
          key: "left",
          label: "室外干球温度",
          telemetryKey: "ambient_temp",
          unit: "℃",
          ...(leadEnv ? { deviceId: leadEnv.id } : {}),
        },
        {
          key: "right",
          label: "乙二醇防冻配比",
          assetId: siteId,
          attributeKey: "glycolConcentrationPct",
          attributeScope: "SERVER_SCOPE",
          unit: "%",
        },
      ],
    }),
  },
  {
    id: "lib-site-elec-usage",
    category: "energy",
    categoryLabel: "能耗与碳排",
    widgetType: "metric-card",
    title: "项目空间综合用电量统计卡",
    subtitle: "ELECTRICITY USAGE",
    description: "对接 guard-energy 综合用能接口（/api/energy/comprehensive），展示当日/当月冷热源总用电量与同环比。",
    defaultSize: { w: 20.2, h: 19.0 },
    preferredZone: "right",
    build: ({ siteScope }) => ({
      scope: siteScope,
      dataSource: "energy",
      energyMetric: "usage",
      energyKind: "elec",
    }),
  },
  {
    id: "lib-site-energy-cost",
    category: "energy",
    categoryLabel: "能耗与碳排",
    widgetType: "metric-card",
    title: "项目空间峰谷用能电费成本卡",
    subtitle: "ENERGY COST",
    description: "基于项目空间峰谷平电价与实时用电量核算冷热源运行电费支出，辅助削峰填谷经济调度。",
    defaultSize: { w: 20.2, h: 19.0 },
    preferredZone: "right",
    build: ({ siteScope }) => ({
      scope: siteScope,
      dataSource: "energy",
      energyMetric: "cost",
    }),
  },
  {
    id: "lib-site-carbon-tce",
    category: "energy",
    categoryLabel: "能耗与碳排",
    widgetType: "metric-card",
    title: "项目空间碳排放与折标煤统计卡",
    subtitle: "CARBON & TCE",
    description: "实时折算院区冷热源二氧化碳排放当量（tCO₂）与标准煤消耗（tce），支撑绿色医院节能考核。",
    defaultSize: { w: 20.2, h: 19.0 },
    preferredZone: "right",
    build: ({ siteScope }) => ({
      scope: siteScope,
      dataSource: "energy",
      energyMetric: "carbon",
    }),
  },
  {
    id: "lib-site-energy-ranking",
    category: "energy",
    categoryLabel: "能耗与碳排",
    widgetType: "bar-compare",
    title: "院区分区用能横向排行",
    subtitle: "SUB-REGION ENERGY RANK",
    description: "横向对比门诊医技楼、住院部大楼、急诊行政楼与冷热源机房各分区能耗占比排名。",
    defaultSize: { w: 25.8, h: 18.0 },
    preferredZone: "bottom",
    build: ({ siteScope }) => ({
      scope: siteScope,
      dataSource: "energy",
      energyMetric: "ranking",
    }),
  },
  {
    id: "lib-modbus-rpc-bar",
    category: "control",
    categoryLabel: "控台与告警",
    widgetType: "control-bar",
    title: "Modbus §17 远程启停与复位控台",
    subtitle: "40051 / 40057 RPC",
    docRef: "手册 §17.2 40051/40057",
    description: "提供主模块启停切换（40051 二次确认）、备用模块投切与 40057 故障远程复位双向 RPC 按钮。",
    defaultSize: { w: 20.2, h: 13.5 },
    preferredZone: "right",
    build: ({ leadHp, standbyHp }) => {
      if (!leadHp) return { controls: [] };
      const leadLabel = formatPlatformDeviceName({ name: leadHp.name, label: leadHp.label });
      const standbyLabel = standbyHp ? formatPlatformDeviceName({ name: standbyHp.name, label: standbyHp.label }) : "备用模块";
      return {
        controls: [
          {
            key: "hp-lead-power",
            label: `${leadLabel} 启停`,
            deviceId: leadHp.id,
            commandId: "setSystemPower",
            kind: "toggle",
            stateKey: "sys_run_state",
            onParams: { running: true },
            offParams: { running: false },
            confirmText: `确认通过 Modbus 40051 切换「${leadLabel}」运行状态？`,
          },
          ...(standbyHp && standbyHp.id !== leadHp.id
            ? [
                {
                  key: "hp-standby-power",
                  label: `${standbyLabel} 投切`,
                  deviceId: standbyHp.id,
                  commandId: "setSystemPower",
                  kind: "toggle" as const,
                  stateKey: "sys_run_state",
                  onParams: { running: true },
                  offParams: { running: false },
                },
              ]
            : []),
          {
            key: "hp-lead-reset",
            label: "40057 故障复位",
            deviceId: leadHp.id,
            commandId: "resetAlarm",
            kind: "button",
            params: { reset: true },
          },
        ],
      };
    },
  },
  {
    id: "lib-manual-alarm-ticker",
    category: "control",
    categoryLabel: "控台与告警",
    widgetType: "alarm-ticker",
    title: "手册 §18 故障代码实时诊断窗",
    subtitle: "FAULT CODES TICKER",
    docRef: "手册 §18 全量故障表",
    description: "实时滚动展示活跃故障告警（SW754 高压、RT823 排气过热、VF115 IPM过温、WT787 防冻等）并支持确认/清除。",
    defaultSize: { w: 20.2, h: 28.0 },
    preferredZone: "right",
    build: () => ({
      alarmLimit: 8,
    }),
  },
];

function WidgetTypeThumb({ type }: { type: string }) {
  const stroke = "#38bdf8";
  const accent = "#22d3ee";
  if (type === "gauge-ring") {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden>
        <circle cx="22" cy="16" r="11" stroke="rgba(56,189,248,0.22)" strokeWidth="4" />
        <path d="M22 5 A11 11 0 1 1 12.5 21.5" stroke={accent} strokeWidth="4" strokeLinecap="round" />
        <text x="22" y="19" textAnchor="middle" fill="#e2e8f0" fontSize="7" fontWeight="700">78%</text>
      </svg>
    );
  }
  if (type === "trend-chart") {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden>
        <polyline points="4,24 12,18 20,20 28,11 36,13 41,7" stroke={accent} strokeWidth="2" fill="none" />
        <polyline points="4,27 12,24 20,25 28,19 36,21 41,16" stroke="#a855f7" strokeWidth="1.5" strokeDasharray="2 2" fill="none" />
      </svg>
    );
  }
  if (type === "bar-compare" || type === "device-list") {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden>
        <rect x="5" y="6" width="28" height="4" rx="2" fill={stroke} />
        <rect x="5" y="14" width="34" height="4" rx="2" fill={accent} />
        <rect x="5" y="22" width="21" height="4" rx="2" fill="rgba(56,189,248,0.55)" />
      </svg>
    );
  }
  if (type === "control-bar") {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden>
        <rect x="4" y="10" width="17" height="12" rx="6" stroke={accent} strokeWidth="1.6" />
        <circle cx="15" cy="16" r="3.5" fill="#4ade80" />
        <rect x="25" y="10" width="15" height="12" rx="3" fill="rgba(56,189,248,0.22)" stroke={stroke} strokeWidth="1.2" />
      </svg>
    );
  }
  if (type === "alarm-ticker") {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden>
        <path d="M22 5 L37 27 H7 Z" stroke="#f87171" strokeWidth="1.8" fill="rgba(239,68,68,0.14)" />
        <line x1="22" y1="12" x2="22" y2="19" stroke="#fca5a5" strokeWidth="2" />
        <circle cx="22" cy="23" r="1.3" fill="#fca5a5" />
      </svg>
    );
  }
  return (
    <svg width="44" height="32" viewBox="0 0 44 32" fill="none" aria-hidden>
      <rect x="4" y="5" width="36" height="22" rx="4" stroke="rgba(56,189,248,0.45)" strokeWidth="1.4" fill="rgba(14,165,233,0.1)" />
      <rect x="8" y="9" width="16" height="5" rx="1.5" fill={accent} />
      <rect x="8" y="18" width="12" height="4" rx="1" fill="rgba(226,232,240,0.65)" />
      <rect x="24" y="18" width="12" height="4" rx="1" fill="rgba(56,189,248,0.65)" />
    </svg>
  );
}

export interface PresetWidgetLibraryDrawerProps {
  open: boolean;
  onClose: () => void;
  layout?: SceneWidgetLayout | null;
  platform?: SceneDocument["platform"];
  devices?: Device[];
  onChangeLayout?: (next: SceneWidgetLayout) => void;
  onFocusWidget?: (widgetId: string) => void;
  browseOnly?: boolean;
  onJumpToDesign?: () => void;
}

export function PresetWidgetLibraryDrawer({
  open,
  onClose,
  layout,
  platform,
  devices = [],
  onChangeLayout,
  onFocusWidget,
  browseOnly = false,
  onJumpToDesign,
}: PresetWidgetLibraryDrawerProps) {
  const [category, setCategory] = useState<PresetWidgetCategory>("all");
  const [search, setSearch] = useState("");

  const ctx = useMemo<PresetBuildContext>(() => {
    const siteId = platform?.siteId || "asset-park-001";
    const siteName = platform?.siteName || "医院";
    const siteScope: SceneWidgetScope = { kind: "site", siteId, siteName };
    const heatPumps = devices.filter((d) =>
      /heat_pump|chiller|模块机|热泵|冷水|主机/i.test(`${d.type} ${d.label ?? ""} ${d.name}`),
    );
    const pumps = devices.filter(
      (d) => /hvac_pump|pump|离心泵|循环泵|水泵/i.test(`${d.type} ${d.label ?? ""} ${d.name}`) && !heatPumps.includes(d),
    );
    const meters = devices.filter((d) => /meter|电表|进线/i.test(`${d.type} ${d.label ?? ""} ${d.name}`));
    const envs = devices.filter((d) => /env|气象|温湿度/i.test(`${d.type} ${d.label ?? ""} ${d.name}`));
    const unitFilter = heatPumps.some((d) => /模块机/.test(`${d.label ?? ""} ${d.name}`)) ? "模块机" : "热泵";

    return {
      siteId,
      siteName,
      siteScope,
      unitFilter,
      leadHp: heatPumps[0] ?? devices[0],
      standbyHp: heatPumps[heatPumps.length - 1] ?? heatPumps[0] ?? devices[0],
      leadPump: pumps[0] ?? heatPumps[0] ?? devices[0],
      leadMeter: meters[0] ?? devices[0],
      leadEnv: envs[0] ?? devices[0],
    };
  }, [platform?.siteId, platform?.siteName, devices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PRESET_SCENE_WIDGET_LIBRARY.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return `${item.title} ${item.subtitle} ${item.description} ${item.docRef ?? ""} ${item.categoryLabel}`
        .toLowerCase()
        .includes(q);
    });
  }, [category, search]);

  const installPreset = (entry: PresetWidgetLibraryEntry) => {
    if (browseOnly || !onChangeLayout) {
      onJumpToDesign?.();
      return;
    }
    const base = layout ?? EMPTY_WIDGET_LAYOUT;
    const built = entry.build(ctx);
    const zoneHint =
      entry.preferredZone === "bottom"
        ? { x: 24, y: 78 }
        : entry.preferredZone === "right"
          ? { x: 77.8 }
          : { x: 2.0 };
    const placed = placeNewWidget(base, entry.widgetType, {
      ...zoneHint,
      w: entry.defaultSize.w,
      h: entry.defaultSize.h,
      title: entry.title,
      subtitle: entry.subtitle,
      ...built,
    });
    const next = withWidgetLayout(base, [...base.widgets, placed], base.glassOpacity ?? 0.28);
    onChangeLayout(next);
    onFocusWidget?.(placed.id);
    message.success(`已将微件「${entry.title}」加入当前大屏并自动绑定项目空间数据`);
  };

  return (
    <Drawer
      title={`📚 微件库（共沉淀 ${PRESET_SCENE_WIDGET_LIBRARY.length} 款冷热源与院区标准微件）`}
      placement="right"
      size={500}   /* antd 6：width 已废弃，size 接受 number/string */
      open={open}
      onClose={onClose}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 12, color: "var(--ngx-color-muted, #64748b)", lineHeight: 1.55 }}>
          {browseOnly
            ? "汇集历次迭代沉淀的全部水力防冻、涡旋压缩机、变频驱动、模块机群控、综合能耗碳排与 Modbus 远程控台微件。进入任一场景的「进入设计」即可一键安装到画布四周。"
            : `汇集历次迭代沉淀的全部水力防冻、涡旋压缩机、变频驱动、模块机群控、综合能耗碳排与 Modbus 远程控台微件。点击「一键上屏」将自动匹配当前项目空间（${ctx.siteName}）的实时设备与 SERVER_SCOPE 属性。`}
        </div>

        <Input.Search
          allowClear
          placeholder="搜索微件名称、Modbus 寄存器（如 30008 / 40051）或故障码…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          data-testid="widget-library-search"
        />

        <Space wrap size={[6, 6]}>
          {CATEGORY_TABS.map((tab) => (
            <Button
              key={tab.key}
              size="small"
              type={category === tab.key ? "primary" : "default"}
              onClick={() => setCategory(tab.key)}
            >
              {tab.label}
            </Button>
          ))}
        </Space>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }} data-testid="preset-widget-library-list">
          {filtered.map((item) => {
            const alreadyCount = (layout?.widgets ?? []).filter((w) => w.title === item.title).length;
            return (
              <div
                key={item.id}
                data-testid={`preset-widget-${item.id}`}
                style={{
                  display: "flex",
                  gap: 12,
                  alignItems: "flex-start",
                  padding: "11px 12px",
                  borderRadius: 10,
                  border: "1px solid rgba(56, 189, 248, 0.25)",
                  background: "rgba(15, 23, 42, 0.04)",
                }}
              >
                <div
                  style={{
                    width: 54,
                    height: 44,
                    borderRadius: 8,
                    background: "#0b1628",
                    border: "1px solid rgba(56, 189, 248, 0.3)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <WidgetTypeThumb type={item.widgetType} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                    <strong style={{ fontSize: 13 }}>{item.title}</strong>
                    <Tag color="blue" style={{ margin: 0, fontSize: 10 }}>{item.categoryLabel}</Tag>
                    {item.docRef ? (
                      <Tag color="cyan" style={{ margin: 0, fontSize: 10 }}>{item.docRef}</Tag>
                    ) : null}
                    {alreadyCount > 0 ? (
                      <Tag color="green" style={{ margin: 0, fontSize: 10 }}>已在屏 ×{alreadyCount}</Tag>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ngx-color-muted, #64748b)", lineHeight: 1.5 }}>
                    {item.description}
                  </div>
                </div>

                <Button
                  type="primary"
                  size="small"
                  data-testid={`install-preset-${item.id}`}
                  onClick={() => installPreset(item)}
                  style={{ flexShrink: 0, alignSelf: "center" }}
                >
                  {browseOnly ? "去场景使用" : "＋ 一键上屏"}
                </Button>
              </div>
            );
          })}
          {filtered.length === 0 ? (
            <div style={{ textAlign: "center", padding: "28px 0", color: "#94a3b8" }}>
              没有找到匹配的微件，请切换分类或清空关键词重试。
            </div>
          ) : null}
        </div>
      </div>
    </Drawer>
  );
}
