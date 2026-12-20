"use client";

/**
 * 左侧资源面板的第五个模块 —— 平台设备（guard-server 只读接入）。
 *
 * <h3>它做什么</h3>
 * 从 guard-server 拉「场站 → 设备」清单和场站声明的能源品种／指标位号，
 * 作图时用来选型：看一眼现场到底有哪些设备、叫什么、挂在哪座场站。
 *
 * <h3>它刻意不做什么</h3>
 * ⛔ 不写平台：所有请求都过 `/api/tb/*` 的只读白名单，前端连写接口的路径都没有。
 * ⛔ 不存绑定关系：把「画布图元 ↔ 平台设备」写进工程 JSON 会改动导出格式，
 *    而这份 JSON 必须能被原工艺站打开（`project-json.ts` 的核心约束）。
 *    绑定属于第二阶段（B），这一阶段只保证「数据能读到、能落到画布上」。
 */

import { TbInput } from "@/components/TbFields";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import type { AuthHeadersConfig } from "@/core/vfsClient";
import { useStudioBusStore } from "@/stores/useStudioBusStore";
import { ngxConfirm } from "./ngxConfirm";
import {
  fetchAllPlatformDevices,
  fetchPlatformMetricParams,
  fetchPlatformScopeOptions,
  fetchPlatformSites,
  filterDevicesByGroup,
  type TbEnergyKind,
  type TbScopeOption,
  type TbSiteAsset,
  type TbSiteDevice,
} from "../api/platform";
import { listHmiProjects, type HmiProjectSummary } from "../api/projects";
import { useHmiBindingStore } from "../stores/binding.store";
import { nextObjectId, type SgueDeviceObject } from "@idt/hmi-core/model";

import {
  EgPlugConnect as PlugZap,
  EgRefresh as RefreshCw,
  EgSearch as Search,
  EnergyGlyph,
  buildHmiDeviceGlyphDataUri,
  resolveEquipmentGlyphName,
} from "@/components/EnergyGlyph";
import { NgxSelect } from "./NgxSelect";
import { useStudio } from "./StudioContext";

/**
 * 落到画布的通用设备图元。
 *
 * 为什么不用平台的真实图元：2d-ngx 的设备素材是「用户自己导入的图片」，
 * 没有一套内置的设备图形库可以按 `type` 映射。这里给一个中性的深色 HMI 框，
 * 作图的人接着用属性面板换图即可 —— 比自造几十个假图标更诚实。
 */
const DEVICE_BOX = { width: 160, height: 100 } as const;

const PANEL = "px-[13px] py-4";
const KICKER = "section-kicker text-[10px] tracking-[1.6px] text-sgue-kicker";
const HEADING = "mt-[3px] text-[18px] leading-6 font-semibold text-sgue-fg";
const FIELD =
  "flex h-[34px] w-full items-center gap-2 rounded-sgue border border-sgue-line-5 bg-sgue-search px-[9px] text-[#7190b5]";
const NATIVE_INPUT =
  "w-full border-0 bg-transparent p-0 text-xs text-[#e0e9f4] outline-none";
const ROW =
  "flex w-full items-center justify-between gap-2 rounded-sgue border border-sgue-line-3 bg-[#182333] px-[9px] py-[7px] text-left text-xs transition-[background,border-color] duration-[120ms] hover:border-sgue-hover-line hover:bg-sgue-hover";

export function PlatformLibrary({ hidden }: { hidden?: boolean }) {
  const { store } = useStudio();
  /*
   * 身份从 3d 的全局 store 拿，不从 props 逐层传。
   * 理由：那是 3d 既有的单一真相源（`ClosedLoopStudioPage` 用同一个 store
   * 的 setRole 同步会话），再开一条 prop 链只会让两边可能不一致。
   */
  const auth: AuthHeadersConfig = useStudioBusStore((s) => s.auth);

  const [statusError, setStatusError] = useState<string | null>(null);

  const [sites, setSites] = useState<TbSiteAsset[]>([]);
  const [siteId, setSiteId] = useState<string>("");

  /* 场站里的分组（用能分项 / 区域 / 用能性质 / 空间位置四个维度之一） */
  const [groups, setGroups] = useState<TbScopeOption[]>([]);
  const [groupId, setGroupId] = useState<string>("");
  const [groupDimension, setGroupDimension] = useState(false);
  /** 场站下**全量**设备（分组过滤的候选集）。 */
  const [siteDevices, setSiteDevices] = useState<TbSiteDevice[]>([]);

  const selectSite = useHmiBindingStore((st) => st.selectSite);
  const selectGroup = useHmiBindingStore((st) => st.selectGroup);
  const setBinding = useHmiBindingStore((st) => st.setBinding);
  /** 绑定状态是真相源：从 URL 打开图纸时由 ProjectLibrary 写入，面板必须跟随。 */
  const boundSiteId = useHmiBindingStore((st) => st.binding.siteId);
  const boundGroupId = useHmiBindingStore((st) => st.binding.groupId);
  const navigate = useNavigate();
  /** 当前打开的图纸：不能把「自己」列为跳转目标（点了没反应，像是坏了）。 */
  const { hmiId: currentHmiId } = useParams<{ hmiId?: string }>();

  /*
   * 当前分组下、**已经有图纸**的子分组 —— 用于「跳转到子分组大屏」。
   *
   * <p>为什么需要图纸列表：只靠 scope-options 只知道「有哪些子分组」，
   * 不知道「哪些子分组已经建了图」。跳转的前提是目标存在。
   */
  const [projects, setProjects] = useState<HmiProjectSummary[]>([]);

  const [devices, setDevices] = useState<TbSiteDevice[]>([]);
  const [deviceTotal, setDeviceTotal] = useState(0);
  const [deviceTruncated, setDeviceTruncated] = useState(false);

  const [kinds, setKinds] = useState<TbEnergyKind[]>([]);

  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 放置后的提示。不静默：用户点了按钮必须有可见反馈。 */
  const [notice, setNotice] = useState<string | null>(null);

  /* ------------------------------------------------------------ 首次连接 */
  /**
   * 请求序号（2026-12-03 实测踩到）。
   *
   * `auth` 会在挂载后很快变一次：store 的初始 token 是 null，
   * `HmiEditorPage` 拿到真实 token 后 setRole 再触发一次。
   * 于是两个 `loadSites` 并发：先发的那个（无 token）必定 401。
   * 若不管顺序，旧的失败会**覆盖**新的成功 —— 实测表现为
   * 「场站列表出来了，但顶上一行红的 HTTP 401」。
   *
   * 序号比 AbortController 简单：我们不需要真的中止请求，
   * 只需要让**过期的响应不写状态**。
   */
  const loadSeq = useRef(0);
  /*
   * 选场站 effect 里要用「场站显示名」写进绑定，但 `sites` 不能进它的依赖数组
   * （注释说得对：只取显示名，不该因 sites 变化重拉设备）。
   * 而 effect 闭包里读 `sites` 拿到的是**旧值**（很可能还是空数组）——
   * 实测后果：绑定里 `siteName` 一直是空串，图纸列表只能显示分组名。
   * 用 ref 持有最新一份，effect 里读 ref。
   */
  const sitesRef = useRef<TbSiteAsset[]>([]);

  const loadSites = useCallback(async () => {
    if (!auth.token) return;
    const seq = ++loadSeq.current;
    setStatusError(null);
    try {
      const visible = await fetchPlatformSites(auth);
      if (seq !== loadSeq.current) return; // 已有更新的请求在飞
      // ★ 返回里混着组织与场站，必须用 energyIsSite 筛，不能假设都是场站。
      const onlySites = visible.assets.filter((asset) => asset.energyIsSite === true);
      setSites(onlySites);
      sitesRef.current = onlySites;
      /*
       * 优先用绑定里已指定的场站（从 URL 打开图纸的情形），否则取第一个。
       * 但绑定的场站必须在本用户可见范围内 —— 否则会选一个下拉里根本不存在的值。
       */
      const current = useHmiBindingStore.getState().binding;
      const bound = current.siteId;
      const matchedById = bound ? onlySites.find((s) => s.id.id === bound) : undefined;
      const matchedByName =
        !matchedById && current.siteName
          ? onlySites.find((s) => {
              const lbl = (s.label || s.name || "").trim();
              const target = current.siteName.trim();
              return Boolean(lbl && target && (lbl === target || lbl.includes(target) || target.includes(lbl)));
            })
          : undefined;
      const resolvedBoundSite = matchedById ?? matchedByName;
      if (bound) {
        if (resolvedBoundSite) {
          const resolvedId = resolvedBoundSite.id.id;
          const resolvedLabel = current.siteName || resolvedBoundSite.label || resolvedBoundSite.name || "";
          setSiteId(resolvedId);
          setBinding({
            siteId: resolvedId,
            siteName: resolvedLabel,
            ...(current.groupId === bound ? { groupId: resolvedId } : {}),
          });
        } else {
          /* 已在创建时锁定场站，严禁被 fallback 第一个场站覆盖！ */
          setSiteId(bound);
        }
      } else if (onlySites[0]) {
        const fallbackId = onlySites[0].id.id;
        const fallbackLabel = onlySites[0].label || onlySites[0].name || "";
        setSiteId((cur) => cur || fallbackId);
        selectSite(fallbackId, fallbackLabel);
      }
    } catch (caught) {
      if (seq !== loadSeq.current) return;
      setStatusError(caught instanceof Error ? caught.message : String(caught));
    }
    // auth 变化（登录 / 换客户）时必须重新拉，否则会拿旧身份的场站清单
  }, [auth, setBinding, selectSite]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await loadSites();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [loadSites]);

  /*
   * 平台图纸清单（只用到 id/name/binding）。
   * 拉取失败不报错、不阻塞面板 —— 「跳转到子分组大屏」是锦上添花，
   * 拿不到就只是不显示入口，不能让整个「平台」面板变成错误页。
   */
  const loadProjects = useCallback(async () => {
    try {
      const list = await listHmiProjects(auth);
      setProjects(list);
    } catch {
      setProjects([]);
    }
  }, [auth]);

  useEffect(() => {
    /*
     * 每次面板「变为可见」都重拉：用户刚在「工程」面板保存完一张图，
     * 切回「平台」就想看到它出现在「子分组大屏」里。
     * 只在挂载时拉一次是不够的 —— 四个库是常驻挂载的（hidden 切换而已），
     * 永远等不到第二次挂载。
     */
    if (hidden) return;
    let cancelled = false;
    void (async () => {
      await loadProjects();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [loadProjects, hidden]);

  /* ------------------------------------------------------------ 选场站后 */
  useEffect(() => {
    if (!siteId) {
      setSiteDevices([]);
      setDevices([]);
      setDeviceTotal(0);
      setDeviceTruncated(false);
      setKinds([]);
      setGroups([]);
      setGroupId("");
      setGroupDimension(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    /*
     * ★ 只在「真的换了场站」时清空分组。
     *
     * 历史：这里原来无条件 `setGroupId("")`。但从 URL 打开一张绑了分组的图纸时，
     * 绑定会**同时**写入 siteId 与 groupId：跟随 effect 先把 groupId 设成目标值，
     * 接着 siteId 变化触发本 effect，又把它清成空 —— 结果「图对了、分组空了」，
     * 且 binding.groupId 仍是目标分组，两者分叉（审查发现的真实缺陷）。
     */
    if (useHmiBindingStore.getState().binding.siteId !== siteId) {
      setGroupId("");
    }
    void (async () => {
      try {
        const [devicePage, metricParams, scope] = await Promise.all([
          fetchAllPlatformDevices(auth, siteId, { pageSize: 200 }),
          fetchPlatformMetricParams(auth, siteId),
          /* 分组维度取失败不该拖垮整个面板 —— 退化成「只有场站级」即可 */
          fetchPlatformScopeOptions(auth, siteId).catch(() => null),
        ]);
        if (cancelled) return;
        setSiteDevices(devicePage.data);
        setDevices(devicePage.data);
        setDeviceTotal(devicePage.totalElements);
        setDeviceTruncated(devicePage.truncated);
        setKinds(metricParams.kinds ?? []);
        if (scope && scope.dimension) {
          setGroups(scope.options ?? []);
          setGroupDimension(true);
        } else {
          /* 物理结构视图没有分组维度：隐藏分组下拉，而不是给一个空下拉 */
          setGroups([]);
          setGroupDimension(false);
        }
        const site =
          sitesRef.current.find((item) => item.id.id === siteId) ??
          sites.find((item) => item.id.id === siteId);
        const siteLabel = site?.label || site?.name || "";
        /*
         * ★ 别无条件调 `selectSite` ── 它会清空 groupId。
         *
         * 从 URL 打开一张绑了分组的图纸时，ProjectLibrary 已经把绑定写进 store；
         * 这里如果再把分组清掉，用户看到的就是「图对了、分组空了」。
         * 所以：同场站 → 只补名字，保留分组；真换场站 → 才清空。
         */
        const current = useHmiBindingStore.getState().binding;
        if (current.siteId === siteId) {
          setBinding({ siteId, siteName: siteLabel });
        } else {
          selectSite(siteId, siteLabel);
        }
      } catch (caught) {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : String(caught));
        setSiteDevices([]);
        setDevices([]);
        setKinds([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    /* sites 不放进依赖：它只用于取显示名，变化时不该重拉设备 */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteId, auth]);

  /* ------------------------------------------------------------ 选分组后 */
  /*
   * 分组过滤走通用关系接口（见 api/platform.ts#filterDevicesByGroup）。
   * 选「整个场站」时直接用全量候选，不发关系请求。
   */
  useEffect(() => {
    if (!groupId || groupId === siteId) {
      setDevices(siteDevices);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const scoped = await filterDevicesByGroup(auth, groupId, siteDevices);
        if (cancelled) return;
        setDevices(scoped);
        const group = groups.find((g) => g.id === groupId);
        const preservedName = group?.name || useHmiBindingStore.getState().binding.groupName || "";
        selectGroup(groupId, preservedName);
      } catch (caught) {
        if (cancelled) return;
        setError(`按分组筛选设备失败：${caught instanceof Error ? caught.message : String(caught)}`);
        setDevices(siteDevices);
        const group = groups.find((g) => g.id === groupId);
        const preservedName = group?.name || useHmiBindingStore.getState().binding.groupName || "";
        selectGroup(groupId, preservedName);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, siteDevices, auth]);

  /* -------------------------------------------------- 跟随绑定（真相源） */
  /*
   * 从 URL 打开图纸时，绑定是 ProjectLibrary 异步写进 store 的 ——
   * 比本面板挂载晚。所以不能只在初始化时读一次，要持续跟随。
   * 反向（用户在本面板选）不会打架：值相同时 setState 不产生新渲染。
   */
  useEffect(() => {
    if (!boundSiteId) return;
    setSiteId((cur) => (cur === boundSiteId ? cur : boundSiteId));
  }, [boundSiteId]);

  useEffect(() => {
    setGroupId((cur) => (cur === boundGroupId ? cur : boundGroupId));
  }, [boundGroupId]);

  /* -------------------------------------------------- 子分组大屏（跳转） */
  /**
   * 当前分组下「已经建了图纸」的后代分组。
   *
   * <h3>为什么判据是 path 前缀而不是递归查关系</h3>
   * 后端 `collectCategoryOptions` 已经把整棵子树**展平**到同一个 options 数组里，
   * 并给每项附上了 `path`（「父 / 子 / 孙」）和 `level`。
   * 所以判断「B 是不是 A 的后代」只是一个字符串前缀比较：
   *
   *   b.level > a.level  &&  b.path.startsWith(a.path + " / ")
   *
   * 不需要再发任何关系请求 —— 也就不会把「单层设备查询」那套语义搞混。
   *
   * <h3>为什么还要 projects</h3>
   * options 只告诉你「有哪些子分组」，不告诉你「哪些子分组已经建了图」。
   * 没有图的目标不该出现跳转入口。
   */
  const subGroupProjects = useMemo(() => {
    if (!siteId) return [];
    const current = groups.find((g) => g.id === groupId);
    /* 排掉「当前正在编辑的这张」：它不是「跳转目标」，点了只会原地不动 */
    const sameSite = projects.filter(
      (p) => p.binding?.siteId === siteId && p.id !== currentHmiId,
    );

    /* 没选分组（整个场站）：列出本场站下所有已建图的分组。 */
    if (!current) {
      return sameSite.filter((p) => Boolean(p.binding?.groupId));
    }

    const currentPath = current.path;
    const currentLevel = current.level ?? 0;
    return sameSite.filter((p) => {
      const boundId = p.binding?.groupId;
      if (!boundId || boundId === groupId) return false; // 自己不算
      const target = groups.find((g) => g.id === boundId);
      if (!target) return false;
      if (typeof target.level !== "number" || target.level <= currentLevel) return false;
      /* path 缺失时宁可不列（列出来也无法证明是后代，可能跨分支误跳）。 */
      if (!currentPath || !target.path) return false;
      return target.path.startsWith(`${currentPath} / `);
    });
  }, [projects, groups, groupId, siteId, currentHmiId]);

  /** 分组显示名：层级用全角空格缩进（select 里普通空格会被折叠）。 */
  const groupLabel = useCallback((group: TbScopeOption) => {
    const level = group.level ?? 0;
    if (level <= 0) return group.name;
    return `${"　".repeat(level)}└ ${group.name}`;
  }, []);

  const jumpToProject = useCallback(
    async (project: HmiProjectSummary) => {
      if (store.canUndo) {
        const ok = await ngxConfirm({
          title: "切换图纸",
          message: `即将打开「${project.name}」，当前未保存修改将丢失，确认继续？`,
          confirmText: "继续",
        });
        if (!ok) return;
      }
      navigate(`/studio/hmi/${project.id}`);
    },
    [navigate, store],
  );

  /* ------------------------------------------------------------ 放置到画布 */
  const placeDevice = useCallback(
    (device: TbSiteDevice) => {
      const { width: canvasW, height: canvasH } = store.project.canvas;
      const offset = store.project.objects.length * 24;
      const x = Math.round(canvasW / 2 - DEVICE_BOX.width / 2 + offset);
      const y = Math.round(canvasH / 2 - DEVICE_BOX.height / 2 + offset);
      const displayName = device.label || device.name;
      const object: SgueDeviceObject = {
        id: nextObjectId("device"),
        kind: "device",
        role: "process",
        name: displayName,
        src: buildHmiDeviceGlyphDataUri(`${device.type} ${displayName}`, displayName),
        x,
        y,
        width: DEVICE_BOX.width,
        height: DEVICE_BOX.height,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        status: "original",
      };
      store.commit((project) => ({ ...project, objects: [...project.objects, object] }));
      // 按 ThingsBoard 标准自动注册 EntityAlias + ScadaSymbolBinding
      const aliasId = `alias_${device.id.slice(0, 8)}`;
      const isGw = /网关|gateway/i.test(displayName);
      useHmiBindingStore.getState().upsertEntityAlias({
        id: aliasId,
        alias: displayName,
        filter: {
          type: "singleEntity",
          resolveMultiple: false,
          singleEntity: { entityType: "DEVICE", id: device.id },
        },
      });
      useHmiBindingStore.getState().upsertSymbolBinding(object.id, {
        targetDevice: { type: "entity", entityAliasId: aliasId, label: displayName },
        dataKeys: isGw
          ? [
              { name: "power_total", type: "timeseries", label: "总功率", units: "kW", decimals: 1 },
              { name: "load_rate", type: "timeseries", label: "加载", units: "%", decimals: 1 },
            ]
          : [
              { name: "water_out_temp", type: "timeseries", label: "出水", units: "℃", decimals: 1 },
              { name: "water_in_temp", type: "timeseries", label: "进水", units: "℃", decimals: 1 },
            ],
        behavior: {
          runningState: { action: "GET_TIME_SERIES", getTimeSeries: { key: "sys_run_state" } },
          warningState: {
            action: "GET_TIME_SERIES",
            getTimeSeries: { key: "sys_fault_level" },
            operator: "eq",
            compareValue: 1,
          },
          criticalState: {
            action: "GET_TIME_SERIES",
            getTimeSeries: { key: "sys_fault_level" },
            operator: "gte",
            compareValue: 2,
          },
        },
      });
      store.select([object.id]);
      setNotice(`已放置并绑定「${object.name}」`);
    },
    [store],
  );

  /* ------------------------------------------------------------ 派生视图 */
  const filteredDevices = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return devices;
    return devices.filter(
      (device) =>
        device.name.toLowerCase().includes(needle) ||
        device.label.toLowerCase().includes(needle) ||
        device.type.toLowerCase().includes(needle),
    );
  }, [devices, query]);

  const currentSite = sites.find((site) => site.id.id === siteId);

  /* ------------------------------------------------------------ 渲染 */
  return (
    <div className="platform-library" hidden={hidden}>
      <div className={PANEL}>
        <div className="resource-heading mb-[17px] flex h-[46px] items-center justify-between">
          <div>
            <span className={KICKER}>平台资源</span>
            <h2 className={HEADING}>平台设备</h2>
          </div>
          <button
            type="button"
            className="flex h-7 w-7 items-center justify-center rounded-sgue border border-sgue-line-3 bg-[#182333] text-sgue-fg-btn hover:border-sgue-hover-line hover:bg-sgue-hover"
            title="刷新"
            aria-label="刷新"
            onClick={() => void loadSites()}
          >
            <RefreshCw size={14} />
          </button>
        </div>

        <div className="mb-3.5 rounded-sgue border border-sgue-line-3 bg-[#182333] px-[9px] py-[7px] text-[11px] leading-[1.5]">
          {statusError ? (
            <span className="text-[#ff7a7a]">{statusError}</span>
          ) : (
            <span className="flex items-center gap-1.5 text-[#4ade80]">
              <PlugZap size={12} />
              已连接 · {auth.role === "CUSTOMER_USER" ? "项目视角" : "企业视角"}
            </span>
          )}
        </div>

        {boundSiteId ? (
          <div className="mb-2.5 rounded-sgue border border-sky-400/35 bg-[#102036] px-2.5 py-2 text-[11.5px] text-sky-200">
            <div className="font-semibold text-white">
              范围：{currentSite?.label || currentSite?.name || useHmiBindingStore.getState().binding.siteName || "已绑项目空间"}
            </div>
            <div className="mt-0.5 text-[11px] text-sky-300">
              分组：{groups.find((g) => g.id === groupId)?.name || useHmiBindingStore.getState().binding.groupName || "全站范围"}
            </div>
          </div>
        ) : (
          <>
            <div className="mb-2 block">
              <span className="mb-1 block text-[11px] text-sgue-small">项目空间</span>
              <NgxSelect
                size="sm"
                value={siteId}
                options={
                  sites.length === 0
                    ? [{ value: "", label: "无可见项目空间" }]
                    : sites.map((site) => ({
                        value: site.id.id,
                        label: site.label || site.name,
                        badge: "项目空间",
                      }))
                }
                onChange={(val) => setSiteId(val)}
              />
            </div>
            {groupDimension ? (
              <div className="mb-2 block">
                <span className="mb-1 block text-[11px] text-sgue-small">分组</span>
                <NgxSelect
                  size="sm"
                  value={groupId}
                  options={[
                    { value: "", label: "全站范围" },
                    ...groups.map((group) => ({
                      value: group.id,
                      label: groupLabel(group),
                      badge: "分组",
                    })),
                  ]}
                  onChange={(val) => setGroupId(val)}
                />
              </div>
            ) : null}
          </>
        )}

        {/*
          子分组大屏：选了某个分组时，列出它**下层**已经建好图纸的分组。

          需求口径（客户 2026-12-03）：「子分组也可以创建 2d 或 3d 大屏，
          如果想看子分组的大屏，可以通过点击跳转到子分组大屏」。
          所以这里不做递归设备查询，只做跳转入口 —— 设备仍是单层直接关系。

          条件：同场站 + 子分组的 binding.groupId 能在 options 里找到。
          未选分组（整个场站）时降级为「本场站所有已建图的分组」。
        */}
        {subGroupProjects.length > 0 ? (
          <div className="mb-2 rounded-sgue border border-sgue-line-3 bg-[#182333] px-[9px] py-[7px]">
            <span className="mb-1 block text-[11px] text-sgue-small">
              {groupId ? "子分组大屏" : "本项目空间的大屏"}
            </span>
            <ul className="space-y-1">
              {subGroupProjects.map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 rounded px-1 py-1 text-left text-xs text-[#e0e9f4] hover:bg-sgue-hover"
                    onClick={() => jumpToProject(project)}
                    title={`打开「${project.name}」`}
                  >
                    <span className="truncate">{project.name}</span>
                    <span className="shrink-0 text-[10px] text-sgue-small">
                      {(project.binding?.groupName ||
                        project.binding?.siteName ||
                        "未绑定") + " ↗"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <label className={`${FIELD} mb-2`}>
          <Search size={14} />
          <TbInput
            type="text"
            className={NATIVE_INPUT}
            placeholder="搜索设备名称或类型…"
            aria-label="搜索平台设备"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-sgue-info">
          <span>
            {`设备 ${filteredDevices.length} / ${deviceTotal}`}
            {deviceTruncated ? " · 未全量" : ""}
          </span>
          {loading ? <span className="text-sgue-small">加载中…</span> : null}
        </div>

        {error ? (
          <p className="mb-2 rounded-sgue border border-[#7a2b2b] bg-[#2a1518] px-[9px] py-[7px] text-[11px] text-[#ff7a7a]">
            {error}
          </p>
        ) : null}

        {notice ? (
          <p className="mb-2 text-[11px] text-[#4ade80]">{notice}</p>
        ) : null}

        <div className="mb-3 flex max-h-[42vh] flex-col gap-[5px] overflow-y-auto pr-0.5">
          {filteredDevices.length === 0 && !loading ? (
            <p className="py-3 text-center text-[11px] text-sgue-small">
              {siteId ? "该项目空间下没有匹配的设备" : "先选一座项目空间"}
            </p>
          ) : null}
          {filteredDevices.map((device) => (
            <button
              key={device.id}
              type="button"
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = "copyLink";
                ev.dataTransfer.setData(
                  "application/hmi-bind-device",
                  JSON.stringify({
                    id: device.id,
                    name: device.name,
                    label: device.label || device.name,
                    entityType: "DEVICE",
                  }),
                );
              }}
              className={ROW}
              title={`${device.label || device.name}（${device.type}）· 拖到画布图元上松手即绑，点击则放置新图元`}
              onClick={() => placeDevice(device)}
            >
              <EnergyGlyph name={resolveEquipmentGlyphName(`${device.type} ${device.label} ${device.name}`)} size={18} className="shrink-0 text-[#38bdf8]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[#e0e9f4]">{device.label || device.name}</span>
                <span className="block truncate text-[11px] text-sgue-small">{device.type}</span>
              </span>
              <span className="shrink-0 text-[11px] text-sgue-primary">拖绑</span>
            </button>
          ))}
        </div>

        {/* 场站声明的用能品种与指标位号 —— 选型时对照现场口径。 */}
        <details className="rounded-sgue border border-sgue-line-3 bg-[#141f2f] px-[9px] py-[7px]">
          <summary className="cursor-pointer text-[11px] text-sgue-info">
            {currentSite
              ? `该项目空间用能品种与位号（${kinds.length} 个品种）`
              : "该项目空间用能品种与位号"}
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            {kinds.length === 0 ? (
              <p className="text-[11px] text-sgue-small">暂无品种数据</p>
            ) : null}
            {kinds.map((kind) => (
              <div key={kind.code}>
                <p className="text-[11px] text-[#c9d8ea]">
                  {kind.name}
                  <span className="ml-1 text-sgue-small">
                    {kind.code} · {kind.unit}
                  </span>
                </p>
                <ul className="mt-1 flex flex-wrap gap-1">
                  {kind.params.flatMap((param) =>
                    param.children.map((child) => (
                      <li
                        key={`${kind.code}-${child.key}`}
                        className="rounded border border-sgue-line-5 bg-sgue-search px-1.5 py-0.5 text-[10px] text-sgue-info"
                        title={`${child.name}${child.key === param.name ? "" : ` · ${param.name}`}`}
                      >
                        {child.name}
                        <span className="ml-1 text-sgue-small">{child.key}</span>
                      </li>
                    )),
                  )}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
