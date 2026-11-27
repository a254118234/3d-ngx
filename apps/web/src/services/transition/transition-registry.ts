import { getConnectedGuardClient } from "@idt/data-adapter";

export type TransitionDomain = "env" | "factory" | "hvac" | "custom";
export type TransitionSelectionMode = "fixed" | "cycle" | "scene-map";
export type TransitionCameraStyle = "cinematic-flythrough" | "orbital-sweep" | "hyper-dive";
export type TransitionFxIntensity = "standard" | "ultra";

export interface TransitionPalette {
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
}

export interface TransitionActorConfig {
  /** 六轴工业装配/焊接机械臂台数 (0~4) */
  roboticArms: number;
  /** 持 AR 终端行走巡检小人数量 (0~4) */
  engineers: number;
  /** 磁轨/激光避障 AGV 智能小车数量 (0~4) */
  agvCarts: number;
  /** 货叉动态升降搬运智能叉车数量 (0~2) */
  forklifts: number;
  /** 自动化模组传送产线数量 (0~2) */
  conveyorLines: number;
  /** 高速旋转轴流/离心风机数量 (0~6) */
  axialFans: number;
  /** 空中物联网巡检无人机数量 (0~3) */
  drones: number;
  /** 悬浮 AI 神经网络与物联网脉冲汇聚核心 */
  aiNeuralHub: boolean;
  /** 重型跨跨度智能龙门天车（激光吊索精准落位核心模组） */
  gantryCrane?: boolean;
}

export interface TransitionAnimationSpec {
  id: string;
  builtin?: boolean;
  domain: TransitionDomain;
  name: string;
  badge: string;
  subtitle: string;
  description: string;
  palette: TransitionPalette;
  actors: TransitionActorConfig;
  stages: [string, string, string];
  iotTags: string[];
  cameraStyle?: TransitionCameraStyle;
  fxIntensity?: TransitionFxIntensity;
  /** 可选扩展脚本：支持用户自定义附加粒子/矢量特效 (ctx, state) */
  customEffectCode?: string;
}

export interface SceneTransitionConfig {
  version: 1;
  enabled: boolean;
  /** 过渡动画总时长（毫秒），默认 3000ms（3 秒） */
  durationMs: number;
  /** 是否开启 WebAudio 合成科技感智能装配音效 */
  soundEnabled?: boolean;
  /** 首次打开进入场景时播放智能装配过场动画 */
  triggerOnInitialEnter: boolean;
  /** 在场景间下钻/返回切换时播放智能装配过场动画 */
  triggerOnSceneSwitch: boolean;
  /**
   * 动画调度策略：
   * - `cycle`: 每次进入/切换依次轮播「环境检测 / 工厂节能 / 空调系统 / 新增动画」
   * - `fixed`: 全局统一使用当前选中的过场动画
   * - `scene-map`: 按具体场景绑定对应主题动画（未单独绑定时回退到 activeAnimationId）
   */
  selectionMode: TransitionSelectionMode;
  activeAnimationId: string;
  sceneBindings: Record<string, string>;
  customAnimations: TransitionAnimationSpec[];
}

export const TRANSITION_CONFIG_STORAGE_KEY = "idt-3d-ngx-transition-config-v1";
export const TRANSITION_CYCLE_INDEX_KEY = "idt-3d-ngx-transition-cycle-idx-v1";
export const TRANSITION_CONFIG_EVENT = "ngx-transition-config-changed";

export const BUILTIN_TRANSITION_ANIMATIONS: ReadonlyArray<TransitionAnimationSpec> = [
  {
    id: "env-monitoring",
    builtin: true,
    domain: "env",
    name: "环境检测 · AIoT 全域感知智能装配",
    badge: "ENV-AIOT MATRIX · 全域多光谱环境感知装配",
    subtitle: "激光雷达气象塔层切成型 · 六轴机械臂探头标定 · 无人机/AGV/AR工程师立体采样并网",
    description:
      "面向医院院区、洁净医疗与大气水质环境检测场景：天车吊装中央激光雷达塔，激光层切扫描仪自下而上打印 4 座多参采样舱，六轴机械臂焊接校准光谱探头，采样产线、净化风机、SLAM 采样车、外骨骼工程师与四旋翼无人机同步向陀螺仪 AIoT 神经核心汇聚遥测脉冲。",
    palette: {
      bg: "#020c14",
      primary: "#00f5a0",
      secondary: "#00d9f5",
      accent: "#38bdf8",
      glow: "#6ee7b7",
    },
    actors: {
      roboticArms: 3,
      engineers: 3,
      agvCarts: 3,
      forklifts: 1,
      conveyorLines: 2,
      axialFans: 4,
      drones: 2,
      aiNeuralHub: true,
      gantryCrane: true,
    },
    cameraStyle: "cinematic-flythrough",
    fxIntensity: "ultra",
    stages: [
      "01 · 全域环境空间解构 · 激光雷达塔与洁净采样线就位",
      "02 · 机械臂光谱标定 · 无人机/AGV/AR工程师立体巡检",
      "03 · 净化涡流风机满转 · AIoT 多维环境神经中枢并网",
    ],
    iotTags: [
      "PM2.5/VOCs 激光阵列",
      "洁净压差/温湿度传感",
      "水质余氯/电导探头",
      "5G-LoRaWAN 边缘网关",
      "AI 污染物溯源寻优",
    ],
  },
  {
    id: "factory-energy",
    builtin: true,
    domain: "factory",
    name: "工厂节能 · AI 零碳智造产线装配",
    badge: "ZERO-CARBON SMART FACTORY · 重工产线超燃总装",
    subtitle: "重型龙门天车落位储能舱 · 四台六轴机械臂等离子焊装 · 双层产线/升降叉车/AGV 满载协同",
    description:
      "面向零碳工厂、工业制造与综合能效管控场景：跨跨度龙门天车精准吊装液冷储能与余热回收舱，四台重型六轴机械臂迸发等离子电弧与重力反弹焊花，双层高速流光产线穿过 AI 视觉激光门架，液压叉车举升动力模组，SLAM 车队与 AI 削峰填谷核心完成毫秒级负荷闭环。",
    palette: {
      bg: "#050917",
      primary: "#f59e0b",
      secondary: "#00e5ff",
      accent: "#22c55e",
      glow: "#fde047",
    },
    actors: {
      roboticArms: 4,
      engineers: 2,
      agvCarts: 4,
      forklifts: 2,
      conveyorLines: 2,
      axialFans: 4,
      drones: 2,
      aiNeuralHub: true,
      gantryCrane: true,
    },
    cameraStyle: "cinematic-flythrough",
    fxIntensity: "ultra",
    stages: [
      "01 · 零碳智造基座解构 · 双层柔性产线与天车轨道激活",
      "02 · 四机械臂等离子焊装 · 叉车举升液冷储能与 AGV 调度",
      "03 · 余热涡轮风机启旋 · OPC-UA/TSN 与 AI 能效中枢并网",
    ],
    iotTags: [
      "IE5 永磁同步产线",
      "激光 SLAM 磁轨 AGV",
      "液冷储能 & 余热回收",
      "OPC-UA / TSN 毫秒总线",
      "AI 需量预测与削峰填谷",
    ],
  },
  {
    id: "hvac-system",
    builtin: true,
    domain: "hvac",
    name: "空调系统 · AI 智慧冷热源机房装配",
    badge: "CRYO-THERMAL HVAC TWIN · 智慧冷热源机群总装",
    subtitle: "蓝橙冷热水干管激光成型 · 6 台涡旋热泵模块天车吊装 · 6 组导流筒风机双螺旋涡流喷射",
    description:
      "面向医院集中冷热源、风冷热泵机柜组与智慧水力输配场景：激光扫描面将供回水双色干管与 6 台模块化涡旋热泵机柜实时实体化，重型机械臂焊装阀组与压缩机撬块，液压叉车就位板式换热器，6 台顶排导流轴流风机高速旋转喷射冰蓝/暖橙双螺旋气流并接入 AI COP 群控中枢。",
    palette: {
      bg: "#020817",
      primary: "#38bdf8",
      secondary: "#818cf8",
      accent: "#fb923c",
      glow: "#22d3ee",
    },
    actors: {
      roboticArms: 4,
      engineers: 2,
      agvCarts: 3,
      forklifts: 2,
      conveyorLines: 2,
      axialFans: 6,
      drones: 1,
      aiNeuralHub: true,
      gantryCrane: true,
    },
    cameraStyle: "cinematic-flythrough",
    fxIntensity: "ultra",
    stages: [
      "01 · 冷热源 BIM 激光层切 · 蓝橙供回水干管与基座就位",
      "02 · 天车与机械臂总装热泵机群 · 叉车吊装板式换热撬块",
      "03 · 6 组导流风机双螺旋启旋 · Modbus 40051 与 AI 群控并网",
    ],
    iotTags: [
      "30RBRQ 涡旋热泵矩阵",
      "板换 ΔT 水力包络联锁",
      "变频离心泵 & 电动蝶阀",
      "Modbus RTU 毫秒同步",
      "AI 全局 COP 寻优群控",
    ],
  },
];

export const DEFAULT_SCENE_TRANSITION_CONFIG: SceneTransitionConfig = {
  version: 1,
  enabled: true,
  durationMs: 3000,
  soundEnabled: true,
  triggerOnInitialEnter: true,
  triggerOnSceneSwitch: true,
  selectionMode: "cycle",
  activeAnimationId: "hvac-system",
  sceneBindings: {
    "inst-sx5h-campus": "env-monitoring",
    "inst-sx5h-chiller": "hvac-system",
  },
  customAnimations: [],
};

function clampInt(val: unknown, lo: number, hi: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

export function normalizeAnimationSpec(raw: Partial<TransitionAnimationSpec>, fallbackId?: string): TransitionAnimationSpec {
  const domain: TransitionDomain =
    raw.domain === "env" || raw.domain === "factory" || raw.domain === "hvac" || raw.domain === "custom"
      ? raw.domain
      : "custom";
  const basePreset =
    BUILTIN_TRANSITION_ANIMATIONS.find((p) => p.domain === domain) ?? BUILTIN_TRANSITION_ANIMATIONS[2]!;
  const stagesRaw = Array.isArray(raw.stages) ? raw.stages : [];
  const cameraStyle: TransitionCameraStyle =
    raw.cameraStyle === "cinematic-flythrough" ||
    raw.cameraStyle === "orbital-sweep" ||
    raw.cameraStyle === "hyper-dive"
      ? raw.cameraStyle
      : "cinematic-flythrough";
  const fxIntensity: TransitionFxIntensity = raw.fxIntensity === "standard" ? "standard" : "ultra";

  return {
    id: String(raw.id || fallbackId || `custom-trans-${Date.now().toString(36)}`).trim(),
    builtin: Boolean(raw.builtin),
    domain,
    name: String(raw.name || "自定义 AIoT 智能装配过场").trim(),
    badge: String(raw.badge || "AIOT SMART ASSEMBLY · 智能装配跃迁").trim(),
    subtitle: String(raw.subtitle || basePreset.subtitle).trim(),
    description: String(raw.description || "自定义科技感智能装配与物联网元素联动过渡动画。").trim(),
    palette: {
      bg: raw.palette?.bg || basePreset.palette.bg,
      primary: raw.palette?.primary || basePreset.palette.primary,
      secondary: raw.palette?.secondary || basePreset.palette.secondary,
      accent: raw.palette?.accent || basePreset.palette.accent,
      glow: raw.palette?.glow || basePreset.palette.glow,
    },
    actors: {
      roboticArms: clampInt(raw.actors?.roboticArms, 0, 4, basePreset.actors.roboticArms),
      engineers: clampInt(raw.actors?.engineers, 0, 4, basePreset.actors.engineers),
      agvCarts: clampInt(raw.actors?.agvCarts, 0, 4, basePreset.actors.agvCarts),
      forklifts: clampInt(raw.actors?.forklifts, 0, 2, basePreset.actors.forklifts),
      conveyorLines: clampInt(raw.actors?.conveyorLines, 0, 2, basePreset.actors.conveyorLines),
      axialFans: clampInt(raw.actors?.axialFans, 0, 6, basePreset.actors.axialFans),
      drones: clampInt(raw.actors?.drones, 0, 3, basePreset.actors.drones),
      aiNeuralHub: raw.actors?.aiNeuralHub !== false,
      gantryCrane: raw.actors?.gantryCrane !== false,
    },
    cameraStyle,
    fxIntensity,
    stages: [
      String(stagesRaw[0] || basePreset.stages[0]),
      String(stagesRaw[1] || basePreset.stages[1]),
      String(stagesRaw[2] || basePreset.stages[2]),
    ],
    iotTags:
      Array.isArray(raw.iotTags) && raw.iotTags.length > 0
        ? raw.iotTags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [...basePreset.iotTags],
    customEffectCode: raw.customEffectCode ? String(raw.customEffectCode) : undefined,
  };
}

export function normalizeSceneTransitionConfig(raw?: Partial<SceneTransitionConfig> | null): SceneTransitionConfig {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_SCENE_TRANSITION_CONFIG,
      sceneBindings: { ...DEFAULT_SCENE_TRANSITION_CONFIG.sceneBindings },
      customAnimations: [],
    };
  }
  const mode: TransitionSelectionMode =
    raw.selectionMode === "fixed" || raw.selectionMode === "cycle" || raw.selectionMode === "scene-map"
      ? raw.selectionMode
      : DEFAULT_SCENE_TRANSITION_CONFIG.selectionMode;
  const builtinIds = new Set(BUILTIN_TRANSITION_ANIMATIONS.map((b) => b.id));
  const customAnimations = Array.isArray(raw.customAnimations)
    ? raw.customAnimations
        .filter((item) => item && typeof item === "object")
        .map((item, idx) => normalizeAnimationSpec({ ...item, builtin: false }, `custom-trans-${idx + 1}`))
        .filter((item) => !builtinIds.has(item.id))
    : [];

  const allIds = new Set([...builtinIds, ...customAnimations.map((c) => c.id)]);
  const activeAnimationId =
    raw.activeAnimationId && allIds.has(raw.activeAnimationId)
      ? raw.activeAnimationId
      : DEFAULT_SCENE_TRANSITION_CONFIG.activeAnimationId;

  const sceneBindings: Record<string, string> = { ...DEFAULT_SCENE_TRANSITION_CONFIG.sceneBindings };
  if (raw.sceneBindings && typeof raw.sceneBindings === "object") {
    for (const [k, v] of Object.entries(raw.sceneBindings)) {
      if (typeof v === "string" && (v === "auto" || allIds.has(v))) {
        sceneBindings[k] = v;
      }
    }
  }

  return {
    version: 1,
    enabled: raw.enabled !== false,
    durationMs: clampInt(raw.durationMs, 1500, 8000, 3000),
    soundEnabled: raw.soundEnabled !== false,
    triggerOnInitialEnter: raw.triggerOnInitialEnter !== false,
    triggerOnSceneSwitch: raw.triggerOnSceneSwitch !== false,
    selectionMode: mode,
    activeAnimationId,
    sceneBindings,
    customAnimations,
  };
}

export function getAllTransitionAnimations(config?: SceneTransitionConfig | null): TransitionAnimationSpec[] {
  const normalized = config ? normalizeSceneTransitionConfig(config) : readCachedTransitionConfig();
  return [...BUILTIN_TRANSITION_ANIMATIONS, ...normalized.customAnimations];
}

export function readCachedTransitionConfig(): SceneTransitionConfig {
  if (typeof window === "undefined") return DEFAULT_SCENE_TRANSITION_CONFIG;
  try {
    const raw = window.localStorage.getItem(TRANSITION_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_SCENE_TRANSITION_CONFIG;
    return normalizeSceneTransitionConfig(JSON.parse(raw) as Partial<SceneTransitionConfig>);
  } catch {
    return DEFAULT_SCENE_TRANSITION_CONFIG;
  }
}

export function writeCachedTransitionConfig(config: SceneTransitionConfig): SceneTransitionConfig {
  const normalized = normalizeSceneTransitionConfig(config);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(TRANSITION_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
      window.dispatchEvent(new CustomEvent(TRANSITION_CONFIG_EVENT, { detail: normalized }));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

async function resolveCurrentTenantId(extraHeaders?: Record<string, string>): Promise<string> {
  const client = getConnectedGuardClient();
  if (client) {
    try {
      const user = await client.requestJson<{ tenantId?: { id?: string } | string }>("GET", "/api/auth/user");
      const tid = typeof user?.tenantId === "string" ? user.tenantId : user?.tenantId?.id;
      if (tid) return tid;
    } catch {
      // Fallback below
    }
  }
  try {
    const res = await fetch("/api/auth/user", {
      headers: { Accept: "application/json", ...(extraHeaders ?? {}) },
    });
    if (res.ok) {
      const data = (await res.json()) as { tenantId?: { id?: string } | string };
      const tid = typeof data?.tenantId === "string" ? data.tenantId : data?.tenantId?.id;
      if (tid) return tid;
    }
  } catch {
    // Ignore
  }
  return "tenant-001";
}

export async function fetchRemoteTransitionConfig(extraHeaders?: Record<string, string>): Promise<SceneTransitionConfig> {
  const client = getConnectedGuardClient();
  const tenantId = await resolveCurrentTenantId(extraHeaders);
  const path = `/api/plugins/telemetry/TENANT/${encodeURIComponent(tenantId)}/values/attributes/SERVER_SCOPE?keys=sceneTransitionConfig`;

  try {
    let rows: Array<{ key: string; value: unknown }> | undefined;
    if (client) {
      rows = await client.requestJson<Array<{ key: string; value: unknown }>>("GET", path);
    } else {
      const res = await fetch(path, {
        headers: { Accept: "application/json", ...(extraHeaders ?? {}) },
      });
      if (res.ok) {
        rows = (await res.json()) as Array<{ key: string; value: unknown }>;
      }
    }
    const hit = Array.isArray(rows) ? rows.find((r) => r.key === "sceneTransitionConfig") : undefined;
    if (hit && hit.value) {
      const parsed =
        typeof hit.value === "string"
          ? (JSON.parse(hit.value) as Partial<SceneTransitionConfig>)
          : (hit.value as Partial<SceneTransitionConfig>);
      return writeCachedTransitionConfig(normalizeSceneTransitionConfig(parsed));
    }
  } catch {
    // Offline or standalone fallback
  }
  return readCachedTransitionConfig();
}

export async function saveRemoteTransitionConfig(
  next: SceneTransitionConfig,
  extraHeaders?: Record<string, string>,
): Promise<SceneTransitionConfig> {
  const normalized = writeCachedTransitionConfig(next);
  const client = getConnectedGuardClient();
  const tenantId = await resolveCurrentTenantId(extraHeaders);
  const path = `/api/plugins/telemetry/TENANT/${encodeURIComponent(tenantId)}/attributes/SERVER_SCOPE`;

  try {
    if (client) {
      await client.requestJson("POST", path, { sceneTransitionConfig: normalized });
    } else {
      await fetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(extraHeaders ?? {}),
        },
        body: JSON.stringify({ sceneTransitionConfig: normalized }),
      });
    }
  } catch {
    // Keep localStorage copy even if server is offline
  }
  return normalized;
}

export function resolveAnimationForTransition(
  config: SceneTransitionConfig,
  targetTopologyId?: string | null,
  targetName?: string | null,
  overrideAnimationId?: string | null,
): TransitionAnimationSpec {
  const list = getAllTransitionAnimations(config);
  if (overrideAnimationId) {
    const exact = list.find((a) => a.id === overrideAnimationId);
    if (exact) return exact;
  }

  if (config.selectionMode === "fixed") {
    return list.find((a) => a.id === config.activeAnimationId) ?? list[0]!;
  }

  if (config.selectionMode === "scene-map") {
    if (targetTopologyId && config.sceneBindings[targetTopologyId] && config.sceneBindings[targetTopologyId] !== "auto") {
      const bound = list.find((a) => a.id === config.sceneBindings[targetTopologyId]);
      if (bound) return bound;
    }
    const label = `${targetTopologyId ?? ""} ${targetName ?? ""}`;
    if (/机柜|机组|热泵|空调|chiller|hvac/i.test(label) && !/院区总览/i.test(label)) {
      return list.find((a) => a.id === "hvac-system") ?? list[0]!;
    }
    if (/工厂|产线|车间|配电|节能|factory/i.test(label)) {
      return list.find((a) => a.id === "factory-energy") ?? list[0]!;
    }
    if (/院区|医院|园区|环境|campus|env/i.test(label)) {
      return list.find((a) => a.id === "env-monitoring") ?? list[0]!;
    }
    return list.find((a) => a.id === config.activeAnimationId) ?? list[0]!;
  }

  let idx = 0;
  if (typeof window !== "undefined") {
    try {
      idx = Number(window.sessionStorage.getItem(TRANSITION_CYCLE_INDEX_KEY) || "0") || 0;
      window.sessionStorage.setItem(TRANSITION_CYCLE_INDEX_KEY, String((idx + 1) % list.length));
    } catch {
      idx = 0;
    }
  }
  return list[idx % list.length] ?? list[0]!;
}

export function cloneTransitionAsCustom(source: TransitionAnimationSpec): TransitionAnimationSpec {
  const suffix = Math.random().toString(36).slice(2, 6);
  return normalizeAnimationSpec({
    ...source,
    id: `custom-${source.domain}-${suffix}`,
    builtin: false,
    name: `${source.name}（定制版）`,
    palette: { ...source.palette },
    actors: { ...source.actors },
    stages: [...source.stages] as [string, string, string],
    iotTags: [...source.iotTags],
  });
}

export function createBlankCustomTransition(): TransitionAnimationSpec {
  const suffix = Math.random().toString(36).slice(2, 6);
  return normalizeAnimationSpec({
    id: `custom-aiot-${suffix}`,
    builtin: false,
    domain: "custom",
    name: "智慧园区 AIoT 多智能体超燃总装",
    badge: "CUSTOM AIOT TWIN · 电影级智能装配引擎",
    subtitle: "重型龙门天车 · 六轴机械臂等离子焊装 · 升降叉车 · 激光 SLAM 车队 · AIoT 陀螺中枢",
    description: "用户自定义电影级 3D 科技感智能装配过渡动画，支持自由编排机械臂、天车、小人、AGV、叉车、产线、导流风机与三幕式穿梭镜头。",
    palette: {
      bg: "#05071a",
      primary: "#a855f7",
      secondary: "#00e5ff",
      accent: "#22c55e",
      glow: "#e879f9",
    },
    actors: {
      roboticArms: 4,
      engineers: 2,
      agvCarts: 3,
      forklifts: 2,
      conveyorLines: 2,
      axialFans: 4,
      drones: 2,
      aiNeuralHub: true,
      gantryCrane: true,
    },
    cameraStyle: "cinematic-flythrough",
    fxIntensity: "ultra",
    stages: [
      "01 · 全息空间坐标解构 · 智造产线与天车激光就位",
      "02 · 六轴机械臂/叉车/AGV/外骨骼工程师协同总装",
      "03 · 涡流风机满载启旋 · 陀螺仪 AIoT 中枢超光速并网",
    ],
    iotTags: ["AI 3D 视觉引导", "激光 SLAM 车队", "Modbus/MQTT 毫秒总线", "数字孪生超维并网"],
  });
}
