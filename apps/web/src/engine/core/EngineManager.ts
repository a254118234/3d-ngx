import {
  Asset,
  BLEND_NONE,
  BLEND_NORMAL,
  Color,
  Entity,
  FILLMODE_NONE,
  Vec3,
  type Application,
} from "playcanvas";
import { DEFAULT_ENGINE_CONFIG } from "./EngineConfig";
import { pickDoorNodeNames, pickGaugeNodeNames, pickIndicatorNodeNames, pickSpinNodeNames } from "../animation/visual-nodes";
import {
  inferSpinAxis,
  isSpinClip,
  nearestCommonAncestor,
  trackTargetNames,
  type AnimTrackLike,
} from "../animation/track-mount";
import { disposeSharedPicker } from "../interaction/PickingManager";
import { convertSplatBufferToPlyBuffer, extractModelFileName, isGsplatPathOrName, stripUrlHash } from "../../utils/gsplat-converter";
import { assetUrl } from "../../config/asset-base";

export interface LoadedModel {
  url: string;
  asset: Asset;
  root: Entity;
  byName: Map<string, Entity>;
}

export interface EngineStats {
  fps: number;
  ms: number;
  drawCalls: number;
  triangles: number;
}

/** 管道三态视觉模式（对齐 hvac-3d-showcase SKILL §6.2：[实体 | 透明 | 剖面]） */
export type PipeLookMode = "solid" | "glass" | "cut";

/** 设备运行指示灯六态规范（对齐 hvac-3d-showcase SKILL §5.2 & scada3d-seed.json） */
export type HvacLed6State = "running" | "standby" | "idle" | "fault" | "alarm" | "maint";

export type HvacZonePreset = "overview" | "modules" | "pumps" | "plc";

const LED_6STATE_SPEC: Record<
  HvacLed6State,
  { rgb: [number, number, number]; intensity: number; blink: boolean }
> = {
  running: { rgb: [0x3c / 255, 0xcf / 255, 0x6a / 255], intensity: 0.9, blink: false }, // #3CCF6A
  standby: { rgb: [0x6a / 255, 0xca / 255, 0xa3 / 255], intensity: 0.38, blink: false }, // #6ACAA3
  idle: { rgb: [0x8a / 255, 0x96 / 255, 0xa3 / 255], intensity: 0.0, blink: false }, // #8A96A3
  fault: { rgb: [0xe0 / 255, 0x5d / 255, 0x61 / 255], intensity: 1.0, blink: true }, // #E05D61
  alarm: { rgb: [0xf2 / 255, 0x8c / 255, 0x28 / 255], intensity: 1.0, blink: true }, // #F28C28
  maint: { rgb: [0xdc / 255, 0xb0 / 255, 0x84 / 255], intensity: 0.6, blink: false }, // #DCB084
};

/** 2026-11-12 暖通管道介质上色标准（SKILL §6.2）：供水红 #C8312C、回水蓝 #3E7CA6 */
const PIPE_SUPPLY_RGB: [number, number, number] = [0xc8 / 255, 0x31 / 255, 0x2c / 255];
const PIPE_RETURN_RGB: [number, number, number] = [0x3e / 255, 0x7c / 255, 0xa6 / 255];

/**
 * 引擎侧的渲染规则**默认值**（必须定义在类之前，避免单例构造触发 TDZ）。
 */
export const DEFAULT_RENDER_RULES: ResolvedRenderRules = {
  pipe: { flowSpeed: 1, idleOpacity: 1 },
  valve: { openColor: "#27ae60", closedColor: "#c0392b", tintClosed: false },
  device: { statusRing: false, staleFadeMs: 0 },
};

export const FALLBACK_SPIN_AXIS: [number, number, number] = [0, 0, 1];

interface LayerPlayback {
  play?: (stateName?: string) => void;
  pause?: () => void;
}

interface AnimAttachContext {
  clipLayer: Map<string, string>;
  clipLayerRef: Map<string, unknown>;
  spinAnimated: Set<Entity>;
  spinAxisByNode: Map<Entity, [number, number, number]>;
  spinClipByNode: Map<Entity, string>;
  flowSpeed: number;
}

export class EngineManager {
  static readonly instance = new EngineManager();

  app: Application | null = null;
  model: LoadedModel | null = null;
  private cachedBounds: { min: [number, number, number]; max: [number, number, number] } | null = null;
  private highlightColor = new Color(0x16 / 255, 0x57 / 255, 0xe8 / 255);
  private originalColors = new Map<string, Array<{ mesh: unknown; color: number[] }>>();
  private animationState = new Map<string, { playing: boolean; kind: string }>();
  private animWarned = new Set<string>();
  private clipLayer = new Map<string, string>();
  private clipLayerRef = new Map<string, unknown>();
  private renderRules: ResolvedRenderRules = DEFAULT_RENDER_RULES;
  private pipeOpacity = new Map<object, number>();
  private pipeBaseColor = new Map<object, { diffuse: [number, number, number]; emissive: [number, number, number] }>();
  private pipeEntities = new Set<Entity>();
  private pipeFlowState = new Map<string, boolean>();
  private pipeLookMode: PipeLookMode = "solid";
  /** 水流总开关（Pitfall #28：只控制管道流动动画，绝不影响风扇与仪表指针） */
  private flowMasterEnabled = true;
  /** 单体设备隔离状态（SKILL §6.4） */
  private isolatedNode: string | null = null;
  private isolationBackup = new Map<Entity, boolean>();
  private preIsolationCamera: { yaw: number; pitch: number; distance: number; pivot: [number, number, number] } | null = null;
  private spinNodes = new Map<Entity, { axis: [number, number, number]; speed: number }>();
  private spinAnimated = new Set<Entity>();
  private spinAxisByNode = new Map<Entity, [number, number, number]>();
  private spinClipByNode = new Map<Entity, string>();
  private spinAutoPlayed = new Set<Entity>();
  private swingNodes = new Map<Entity, { kind: "gauge" | "door"; t: number; base: [number, number, number] }>();
  private blinkLedMats = new Map<object, { rgb: [number, number, number]; intensity: number }>();
  private blinkPhase = 0;
  private tintState = new Map<string, string>();
  private tintOriginal = new Map<object, { emissive: [number, number, number]; diffuse: [number, number, number] }>();
  private spinState = new Map<string, boolean>();
  private indicatorState = new Map<string, string>();
  private swingState = new Map<string, string>();
  private loadToken = 0;
  private gsplatTempUrl: string | null = null;

  register(app: Application): void {
    if (this.app && this.app !== app) {
      this.disposeModel();
    }
    this.app = app;
    app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio, 2);
    try {
      app.setCanvasFillMode(FILLMODE_NONE);
    } catch {
      /* 不同版本 API 可能已由 <Application> 设置 */
    }
    this.resizeToContainer();
  }

  resizeToContainer(host?: HTMLElement | null): void {
    const app = this.app;
    if (!app) return;
    const canvas = app.graphicsDevice.canvas as HTMLCanvasElement;
    const wrap = host ?? canvas.parentElement;
    if (!wrap) return;
    const width = Math.max(1, Math.round(wrap.clientWidth));
    const height = Math.max(1, Math.round(wrap.clientHeight));
    if (height > 1600 || width > 4000) return;
    if (canvas.clientWidth === width && canvas.clientHeight === height) return;
    try {
      app.resizeCanvas(width, height);
    } catch {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }
  }

  private overviewFitToken = 0;

  getModelBounds(): { min: [number, number, number]; max: [number, number, number] } | null {
    if (this.cachedBounds) return this.cachedBounds;
    if (!this.model?.root) return null;
    this.cachedBounds = aabbOf(this.model.root);
    return this.cachedBounds;
  }

  refitCamera(): void {
    if (this.isolatedNode) {
      this.setIsolatedNode(null);
    }
    if (this.model?.root) this.fitCameraToModel(this.model.root);
  }

  captureCameraView(): { yaw: number; pitch: number; distance: number; pivot: [number, number, number] } | null {
    const orbit = this.orbitCamera();
    if (!orbit || typeof orbit.yaw !== "number" || typeof orbit.pitch !== "number" || typeof orbit.distance !== "number") {
      return null;
    }
    const pivot = orbit.pivotPoint;
    const x = typeof pivot?.x === "number" ? pivot.x : 0;
    const y = typeof pivot?.y === "number" ? pivot.y : 0;
    const z = typeof pivot?.z === "number" ? pivot.z : 0;
    return { yaw: orbit.yaw, pitch: orbit.pitch, distance: orbit.distance, pivot: [x, y, z] };
  }

  restoreCameraView(view: { yaw: number; pitch: number; distance: number; pivot: [number, number, number] }): boolean {
    this.cancelOverviewFit();
    const camera = this.cameraEntity();
    const orbit = this.orbitCamera();
    if (!camera || !orbit) return false;
    const target = new Vec3(view.pivot[0], view.pivot[1], view.pivot[2]);
    if (orbit.pivotPoint && typeof orbit.pivotPoint.copy === "function") orbit.pivotPoint.copy(target);
    else orbit.pivotPoint = target;
    if (typeof orbit.reset === "function") orbit.reset(view.yaw, view.pitch, view.distance);
    else {
      orbit.yaw = view.yaw;
      orbit.pitch = view.pitch;
      orbit.distance = view.distance;
    }
    orbit._updatePosition?.();
    return true;
  }

  animateCameraDive(targetNodeName?: string | null, mode: "dive" | "pullback" = "dive", durationMs = 420): void {
    const orbit = this.orbitCamera();
    if (!orbit || typeof orbit.distance !== "number") return;
    this.cancelOverviewFit();
    const startDist = orbit.distance;
    const endDist = mode === "dive" ? Math.max(startDist * 0.34, 4) : startDist * 1.45;
    const startPivot = orbit.pivotPoint ? new Vec3(orbit.pivotPoint.x, orbit.pivotPoint.y, orbit.pivotPoint.z) : null;
    let endPivot: Vec3 | null = null;
    if (mode === "dive" && targetNodeName) {
      const entity = this.findEntity(targetNodeName);
      if (entity) {
        const box = aabbOf(entity);
        if (box) {
          endPivot = new Vec3(
            (box.min[0] + box.max[0]) / 2,
            (box.min[1] + box.max[1]) / 2,
            (box.min[2] + box.max[2]) / 2,
          );
        } else {
          endPivot = entity.getPosition().clone();
        }
      }
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / Math.max(120, durationMs));
      const ease = 1 - Math.pow(1 - p, 3);
      orbit.distance = startDist + (endDist - startDist) * ease;
      if (startPivot && endPivot && orbit.pivotPoint) {
        orbit.pivotPoint.x = startPivot.x + (endPivot.x - startPivot.x) * ease;
        orbit.pivotPoint.y = startPivot.y + (endPivot.y - startPivot.y) * ease;
        orbit.pivotPoint.z = startPivot.z + (endPivot.z - startPivot.z) * ease;
      }
      orbit._updatePosition?.();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** 平滑聚焦到指定节点包围盒 */
  focusNode(nodeName: string, durationMs = 360): boolean {
    const entity = this.findEntity(nodeName);
    if (!entity) return false;
    const box = aabbOf(entity);
    if (!box) return false;
    return this.animateOrbitToBox(box, 1.55, durationMs);
  }

  /** 分区快捷视角切换（模块机群 / 水泵区 / PLC控制柜 / 全景总览） */
  focusZonePreset(zone: HvacZonePreset): void {
    if (zone === "overview") {
      this.setIsolatedNode(null);
      this.refitCamera();
      return;
    }
    if (this.isolatedNode) {
      this.setIsolatedNode(null);
    }
    const candidateNames =
      zone === "modules"
        ? ["1", "2", "3", "4", "5", "6", "7", "8", "9"]
        : zone === "pumps"
          ? ["立式管道离心泵", "立式管道离心泵_2", "V-101", "V-103", "PI-101", "PI-102"]
          : ["PLC控制柜", "PLC控制柜_2"];
    const entities = candidateNames
      .map((n) => this.findEntity(n))
      .filter((e): e is Entity => Boolean(e));
    if (!entities.length) {
      this.refitCamera();
      return;
    }
    const combined = mergeEntityBoxes(entities);
    if (!combined) {
      this.refitCamera();
      return;
    }
    this.animateOrbitToBox(combined, zone === "modules" ? 1.25 : 1.75, 420);
  }

  private animateOrbitToBox(
    box: { min: [number, number, number]; max: [number, number, number] },
    distanceFactor = 1.45,
    durationMs = 380,
  ): boolean {
    const orbit = this.orbitCamera();
    if (!orbit || typeof orbit.distance !== "number") return false;
    this.cancelOverviewFit();
    const cx = (box.min[0] + box.max[0]) / 2;
    const cy = (box.min[1] + box.max[1]) / 2;
    const cz = (box.min[2] + box.max[2]) / 2;
    const dx = box.max[0] - box.min[0];
    const dy = box.max[1] - box.min[1];
    const dz = box.max[2] - box.min[2];
    const radius = Math.max(Math.hypot(dx, dy, dz) / 2, 0.9);
    const fov = (DEFAULT_ENGINE_CONFIG.fov * Math.PI) / 180;
    const endDist = Math.max((radius / Math.sin(fov / 2)) * distanceFactor, 2.6);
    const startDist = orbit.distance;
    const startPivot = orbit.pivotPoint ? new Vec3(orbit.pivotPoint.x, orbit.pivotPoint.y, orbit.pivotPoint.z) : new Vec3(cx, cy, cz);
    const endPivot = new Vec3(cx, cy, cz);
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / Math.max(120, durationMs));
      const ease = 1 - Math.pow(1 - p, 3);
      orbit.distance = startDist + (endDist - startDist) * ease;
      if (orbit.pivotPoint) {
        orbit.pivotPoint.x = startPivot.x + (endPivot.x - startPivot.x) * ease;
        orbit.pivotPoint.y = startPivot.y + (endPivot.y - startPivot.y) * ease;
        orbit.pivotPoint.z = startPivot.z + (endPivot.z - startPivot.z) * ease;
      }
      orbit._updatePosition?.();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return true;
  }

  /**
   * 单体设备隔离显示（对齐 hvac-3d-showcase SKILL §6.4）：
   * 隔离选中设备子树，隐藏其余机组、管道、管件、支吊架与壳体建筑，仅保留目标设备与自适应 base-grid；
   * 传 null 时恢复全部原始显隐状态。
   */
  setIsolatedNode(nodeName: string | null): void {
    const root = this.model?.root;
    if (!root) {
      this.isolatedNode = null;
      return;
    }
    if (!nodeName) {
      for (const [ent, prevEnabled] of this.isolationBackup) {
        try {
          ent.enabled = prevEnabled;
        } catch {
          /* 已销毁实体忽略 */
        }
      }
      this.isolationBackup.clear();
      this.isolatedNode = null;
      if (this.preIsolationCamera) {
        this.restoreCameraView(this.preIsolationCamera);
        this.preIsolationCamera = null;
      }
      return;
    }
    const target = this.findEntity(nodeName);
    if (!target) return;

    if (this.isolationBackup.size > 0) {
      for (const [ent, prevEnabled] of this.isolationBackup) {
        ent.enabled = prevEnabled;
      }
      this.isolationBackup.clear();
    } else {
      this.preIsolationCamera = this.captureCameraView();
    }

    const keepSet = new Set<Entity>(collectSubtree(target));
    let cursor: Entity | null = target;
    while (cursor) {
      keepSet.add(cursor);
      if (cursor === root) break;
      cursor = (cursor.parent as Entity | null) ?? null;
    }

    const walk = (node: Entity) => {
      if (keepSet.has(node)) {
        if (node === target) return;
        for (const child of node.children) walk(child as Entity);
        return;
      }
      this.isolationBackup.set(node, node.enabled);
      node.enabled = false;
    };
    walk(root);
    this.isolatedNode = nodeName;
    this.focusNode(nodeName, 340);
  }

  getIsolatedNode(): string | null {
    return this.isolatedNode;
  }

  /**
   * 管道三态视觉切换（SKILL §6.2：[实体 solid | 透明 glass | 剖面 cut]）。
   */
  setPipeLook(mode: PipeLookMode): void {
    this.pipeLookMode = mode;
    this.refreshAllPipeMaterials();
  }

  getPipeLook(): PipeLookMode {
    return this.pipeLookMode;
  }

  /**
   * 水流总开关（SKILL Pitfall #28：仅启停管道流动动画，绝不暂停风扇/摆针动画）。
   */
  setFlowMasterEnabled(enabled: boolean): void {
    if (this.flowMasterEnabled === enabled) return;
    this.flowMasterEnabled = enabled;
    for (const [key, state] of this.animationState) {
      const clip = state.kind;
      if (!clip.endsWith("_flow")) continue;
      const stored = this.clipLayerRef.get(clip) as LayerPlayback | undefined;
      if (!enabled) {
        stored?.pause?.();
      } else if (state.playing) {
        stored?.play?.(clip.split(".")[0]);
      }
      void key;
    }
    this.refreshAllPipeMaterials();
  }

  getFlowMasterEnabled(): boolean {
    return this.flowMasterEnabled;
  }

  private cameraEntity(): Entity | null {
    const rootNode = this.app?.root;
    if (!rootNode || typeof rootNode.findComponents !== "function") return null;
    try {
      const cameras = rootNode.findComponents("camera") as Array<{ entity?: Entity }>;
      return cameras.find((item) => item.entity?.name === "camera")?.entity ?? cameras[0]?.entity ?? null;
    } catch {
      return null;
    }
  }

  private orbitCamera(): OrbitLike | null {
    const camera = this.cameraEntity();
    if (!camera) return null;
    const script = (camera as unknown as { script?: { orbitCamera?: OrbitLike; get?: (name: string) => OrbitLike } }).script;
    return script?.orbitCamera ?? script?.get?.("orbitCamera") ?? null;
  }

  cancelOverviewFit(): void {
    this.overviewFitToken += 1;
  }

  scheduleOverviewFit(): void {
    const token = ++this.overviewFitToken;
    let attempts = 0;
    const tick = () => {
      if (token !== this.overviewFitToken || !this.app?.root) return;
      if (this.model?.root) {
        this.cachedBounds = aabbOf(this.model.root);
        this.fitCameraToModel(this.model.root);
      }
      attempts += 1;
      if (attempts < 12) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  unregister(app?: Application): void {
    if (app && this.app !== app) return;
    this.disposeModel();
    disposeSharedPicker(this.app);
    this.app = null;
  }

  async loadGlb(url: string): Promise<LoadedModel> {
    const app = this.app;
    if (!app) throw new Error("引擎尚未初始化");
    const token = ++this.loadToken;
    this.disposeModel();
    /*
     * 基址在这里拼一次，覆盖下面**全部**加载路径（2026-12-04）：
     *   · GLB 走 `new Asset({url: cleanUrl})` —— PlayCanvas 自己发请求，
     *     所以必须在构造 Asset 之前就拼好；
     *   · gsplat 的 `.splat/.ksplat` 走 `fetch(cleanUrl)` 转 PLY；
     *   · `.ply/.sog` 直接把 cleanUrl 交给 PlayCanvas。
     *
     * <p>传进来的 url 可能是 `/models/x.glb`（站点相对，需拼基址），
     * 也可能是 `blob:` / `https://platform/…`（`assetUrl` 原样返回）。
     *
     * <p>`this.model.url` 仍存**原始** url：那是可移植的标识，
     * 拿它当缓存 key 或回写文档时不能带 CDN 前缀。
     */
    const cleanUrl = assetUrl(stripUrlHash(url));

    if (isGsplatPathOrName(url)) {
      let gsplatLoadUrl = cleanUrl;
      const rawName = extractModelFileName(url);
      let gsplatFileName = rawName.toLowerCase().endsWith(".sog") ? rawName : "scene.ply";

      if (rawName.toLowerCase().endsWith(".splat") || rawName.toLowerCase().endsWith(".ksplat")) {
        const resp = await fetch(cleanUrl);
        if (!resp.ok) throw new Error(`高斯泼溅模型下载失败 (${resp.status})`);
        const plyBuf = convertSplatBufferToPlyBuffer(await resp.arrayBuffer());
        gsplatLoadUrl = URL.createObjectURL(new Blob([plyBuf], { type: "application/octet-stream" }));
        this.gsplatTempUrl = gsplatLoadUrl;
        gsplatFileName = `${rawName.replace(/\.[^.]+$/, "")}.ply`;
      } else if (rawName.toLowerCase().endsWith(".ply")) {
        gsplatFileName = rawName;
      }

      const gsplatAsset = new Asset(`gsplat_${token}`, "gsplat", { url: gsplatLoadUrl, filename: gsplatFileName });
      app.assets.add(gsplatAsset);
      await new Promise<void>((resolve, reject) => {
        gsplatAsset.ready(() => resolve());
        gsplatAsset.on("error", (err: unknown) => {
          reject(err instanceof Error ? err : new Error("高斯泼溅模型解析失败"));
        });
        app.assets.load(gsplatAsset);
      });
      if (token !== this.loadToken || !app.root || this.app !== app) {
        app.assets?.remove(gsplatAsset);
        gsplatAsset.unload();
        throw new Error("模型加载已取消");
      }
      const root = new Entity("GSplatRoot");
      root.addComponent("gsplat", { asset: gsplatAsset });
      root.setLocalEulerAngles(180, 0, 0);
      app.root.addChild(root);
      const byName = new Map<string, Entity>([["GSplatRoot", root]]);
      this.model = { url, asset: gsplatAsset, root, byName };
      this.cachedBounds = aabbOf(root);
      this.resizeToContainer();
      this.fitCameraToModel(root);
      this.scheduleOverviewFit();
      return this.model;
    }

    const asset = new Asset(`model_${token}`, "container", { url: cleanUrl, filename: extractModelFileName(url) || "model.glb" });
    app.assets.add(asset);

    await new Promise<void>((resolve, reject) => {
      asset.ready(() => resolve());
      asset.on("error", (err: unknown) => {
        reject(err instanceof Error ? err : new Error("模型加载失败"));
      });
      app.assets.load(asset);
    });

    if (token !== this.loadToken || !app.root || this.app !== app) {
      app.assets?.remove(asset);
      asset.unload();
      throw new Error("模型加载已取消");
    }

    const resource = asset.resource as {
      instantiateRenderEntity?: (options?: Record<string, unknown>) => Entity;
      instantiateRenderComponent?: () => Entity;
    };
    if (!resource?.instantiateRenderEntity) {
      throw new Error("该资源不是可实例化的 GLB/GLTF 容器");
    }
    const root = resource.instantiateRenderEntity();
    root.name = "ImportedRoot";
    app.root.addChild(root);

    const byName = new Map<string, Entity>();
    const walk = (entity: Entity) => {
      if (entity.name) byName.set(entity.name, entity);
      for (const child of entity.children) walk(child as Entity);
    };
    walk(root);

    this.model = { url, asset, root, byName };
    this.cachedBounds = aabbOf(root);

    /*
     * ★ 按 hvac-3d-showcase SKILL §6.2 2026-11-12 标准为冷热源裸灰管网执行供回水介质分色：
     * 供水红 #C8312C、回水蓝 #3E7CA6，严格保留近黑设备壳体（红线 #2）与电动阀黄执行器/仪表原色。
     */
    this.applyHvacPipeMediumPalette(root, byName);

    attachModelAnimations(app, asset, byName, {
      clipLayer: this.clipLayer,
      clipLayerRef: this.clipLayerRef,
      spinAnimated: this.spinAnimated,
      spinAxisByNode: this.spinAxisByNode,
      spinClipByNode: this.spinClipByNode,
      flowSpeed: this.renderRules.pipe.flowSpeed,
    });
    enableMeshShadows(root);
    this.refreshAllPipeMaterials();
    this.resizeToContainer();
    this.fitCameraToModel(root);
    this.scheduleOverviewFit();
    return this.model;
  }

  disposeModel(): void {
    this.cancelOverviewFit();
    const app = this.app;
    if (this.gsplatTempUrl) {
      URL.revokeObjectURL(this.gsplatTempUrl);
      this.gsplatTempUrl = null;
    }
    if (this.model) {
      this.model.root.destroy();
      if (app) app.assets.remove(this.model.asset);
      this.model.asset.unload();
      this.model = null;
    }
    this.cachedBounds = null;
    this.originalColors.clear();
    this.animationState.clear();
    this.clipLayer.clear();
    this.clipLayerRef.clear();
    this.animWarned.clear();
    this.pipeOpacity.clear();
    this.pipeBaseColor.clear();
    this.pipeEntities.clear();
    this.pipeFlowState.clear();
    this.pipeLookMode = "solid";
    this.flowMasterEnabled = true;
    this.isolatedNode = null;
    this.isolationBackup.clear();
    this.preIsolationCamera = null;
    this.spinNodes.clear();
    this.spinAnimated.clear();
    this.spinAxisByNode.clear();
    this.spinClipByNode.clear();
    this.spinAutoPlayed.clear();
    this.swingNodes.clear();
    this.blinkLedMats.clear();
    this.blinkPhase = 0;
    this.tintState.clear();
    this.tintOriginal.clear();
    this.spinState.clear();
    this.indicatorState.clear();
    this.swingState.clear();
  }

  findEntity(nodeName: string): Entity | undefined {
    return this.model?.byName.get(nodeName);
  }

  listEntityNames(): string[] {
    return this.model ? [...this.model.byName.keys()] : [];
  }

  setVisible(nodeName: string, visible: boolean): void {
    const entity = this.findEntity(nodeName);
    if (entity) entity.enabled = visible;
  }

  getTransform(nodeName: string): { position: [number, number, number]; rotation: [number, number, number]; scale: [number, number, number] } | null {
    const entity = this.findEntity(nodeName);
    if (!entity) return null;
    const p = entity.getLocalPosition();
    const r = entity.getLocalEulerAngles();
    const s = entity.getLocalScale();
    return {
      position: [round3(p.x), round3(p.y), round3(p.z)],
      rotation: [round3(r.x), round3(r.y), round3(r.z)],
      scale: [round3(s.x), round3(s.y), round3(s.z)],
    };
  }

  applyTransform(
    nodeName: string,
    transform: { position?: [number, number, number]; rotation?: [number, number, number]; scale?: [number, number, number] },
  ): void {
    void nodeName;
    void transform;
  }

  restoreHighlights(): void {
    for (const backup of this.originalColors.values()) {
      for (const item of backup) {
        const mat = (item.mesh as { material?: { emissive?: { set: (r: number, g: number, b: number) => void }; update?: () => void } }).material;
        if (mat?.emissive) {
          mat.emissive.set(item.color[0] ?? 0, item.color[1] ?? 0, item.color[2] ?? 0);
          mat.update?.();
        }
      }
    }
    this.originalColors.clear();
  }

  highlight(nodeName: string | null): void {
    this.restoreHighlights();

    if (!nodeName) return;
    const entity = this.findEntity(nodeName);
    if (!entity) return;
    const meshInstances = collectMeshes(entity);
    const backup: Array<{ mesh: { setParameter?: (k: string, v: unknown) => void; getParameter?: (k: string) => unknown; material?: { emissive?: { r: number; g: number; b: number }; update?: () => void } }; color: number[] }> = [];
    for (const mi of meshInstances) {
      const mat = mi.material;
      if (mat?.emissive) {
        backup.push({ mesh: mi, color: [mat.emissive.r, mat.emissive.g, mat.emissive.b] });
        mat.emissive.set(this.highlightColor.r * 0.35, this.highlightColor.g * 0.35, this.highlightColor.b * 0.35);
        mat.update?.();
      }
    }
    this.originalColors.set(nodeName, backup);
  }

  setRenderRules(raw?: Parameters<typeof mergeRenderRules>[0] | null): void {
    this.renderRules = mergeRenderRules(raw);

    const speed = this.renderRules.pipe.flowSpeed;
    for (const [clip, layer] of this.clipLayerRef) {
      if (!clip.endsWith("_flow")) continue;
      this.applyLayerSpeed(layer, speed);
    }
  }

  getRenderRules(): ResolvedRenderRules {
    return this.renderRules;
  }

  private applyLayerSpeed(layer: unknown, speed: number): void {
    try {
      const states = (layer as { _controller?: { _states?: Record<string, { speed?: number }> } })
        ?._controller?._states;
      if (!states) return;
      for (const state of Object.values(states)) {
        state.speed = speed;
      }
    } catch {
      /* 私有结构变动时静默回退 */
    }
  }

  /**
   * 识别冷热机房 GLB 里的管道与管件（L-101..、弯头、三通、法兰、变径），
   * 按供水红 `#C8312C`、回水蓝 `#3E7CA6` 着色并克隆独立材质，
   * 绝不触碰电动阀（`XV-*` 黄执行器）、蝶阀（`V-*`）、压力表（`PI-*`）、支架（`ZJ-*`）与近黑主机外壳。
   */
  private applyHvacPipeMediumPalette(root: Entity, byName: Map<string, Entity>): void {
    const hasChillerPipes = [...byName.keys()].some((k) => /^L-\d+/i.test(k));
    if (!hasChillerPipes) return;

    const clonedByKey = new Map<string, TintableMaterial>();

    const walk = (node: Entity, inheritedMedium: "supply" | "return" | null) => {
      const name = node.name || "";
      if (/^(XV-|V-\d|PI-|ZJ-|PLC|[1-9]$|立式管道离心泵)/i.test(name)) {
        return;
      }
      let medium = inheritedMedium;
      if (/^L-10[2468]|^L-20[2468]|supply|outlet|供水|出水/i.test(name)) {
        medium = "supply";
      } else if (/^L-10[13579]|^L-20[13579]|return|inlet|回水|进水/i.test(name)) {
        medium = "return";
      } else if (/弯头|三通|变径|法兰|管段|pipe/i.test(name) && !medium) {
        const numMatch = /(\d+)\s*$/.exec(name);
        medium = numMatch && Number(numMatch[1]) % 2 === 0 ? "supply" : "return";
      }

      if (medium) {
        this.pipeEntities.add(node);
        const targetRgb = medium === "supply" ? PIPE_SUPPLY_RGB : PIPE_RETURN_RGB;
        const render = (node as unknown as { render?: { meshInstances?: Array<{ material?: TintableMaterial }> } }).render;
        for (const mi of render?.meshInstances ?? []) {
          const mat = mi.material;
          if (!mat?.diffuse) continue;
          const r = mat.diffuse.r;
          const g = mat.diffuse.g;
          const b = mat.diffuse.b;
          const maxCh = Math.max(r, g, b);
          const minCh = Math.min(r, g, b);
          // 铁律 #2：近黑机身材质（max < 0.06）或已有鲜明彩色（黄执行器/红绿灯，饱和度 > 0.22）绝不覆盖
          if (maxCh < 0.06) continue;
          const sat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
          const isAlreadyPipeColored = sat > 0.22 && !(Math.abs(r - targetRgb[0]) < 0.12 && Math.abs(b - targetRgb[2]) < 0.12);
          if (isAlreadyPipeColored) continue;

          let nextMat = mat;
          if (typeof mat.clone === "function") {
            const cacheKey = `${medium}:${(mat as { id?: number }).id ?? "m"}`;
            let cached = clonedByKey.get(cacheKey);
            if (!cached) {
              cached = mat.clone();
              clonedByKey.set(cacheKey, cached);
            }
            nextMat = cached;
            mi.material = nextMat;
          }
          nextMat.diffuse?.set(targetRgb[0], targetRgb[1], targetRgb[2]);
          if (typeof nextMat.metalness === "number") nextMat.metalness = 0.35;
          if (typeof nextMat.gloss === "number") nextMat.gloss = 0.58;
          nextMat.update?.();
          if (!this.pipeBaseColor.has(nextMat)) {
            this.pipeBaseColor.set(nextMat, {
              diffuse: [targetRgb[0], targetRgb[1], targetRgb[2]],
              emissive: [nextMat.emissive?.r ?? 0, nextMat.emissive?.g ?? 0, nextMat.emissive?.b ?? 0],
            });
          }
          if (!this.pipeOpacity.has(nextMat) && typeof nextMat.opacity === "number") {
            this.pipeOpacity.set(nextMat, nextMat.opacity);
          }
        }
      }

      for (const child of node.children) {
        walk(child as Entity, medium);
      }
    };

    walk(root, null);
  }

  private applyPipeMaterialState(entity: Entity, flowing: boolean): void {
    const effectiveFlow = flowing && this.flowMasterEnabled;
    const mode = this.pipeLookMode;
    for (const mi of collectMeshes(entity)) {
      const mat = mi.material;
      if (!mat || typeof mat.opacity !== "number") continue;
      if (!this.pipeOpacity.has(mat)) this.pipeOpacity.set(mat, mat.opacity);
      if (!this.pipeBaseColor.has(mat) && mat.diffuse) {
        this.pipeBaseColor.set(mat, {
          diffuse: [mat.diffuse.r, mat.diffuse.g, mat.diffuse.b],
          emissive: [mat.emissive?.r ?? 0, mat.emissive?.g ?? 0, mat.emissive?.b ?? 0],
        });
      }
      const originalOpacity = this.pipeOpacity.get(mat) ?? 1;
      const base = this.pipeBaseColor.get(mat);

      if (mode === "glass") {
        mat.opacity = effectiveFlow ? 0.28 : 0.16;
        mat.blendType = BLEND_NORMAL;
        if (typeof mat.depthWrite === "boolean") mat.depthWrite = false;
        if (base && mat.emissive) {
          const boost = effectiveFlow ? 0.22 : 0.04;
          mat.emissive.set(base.diffuse[0] * boost, base.diffuse[1] * boost, base.diffuse[2] * boost);
        }
      } else if (mode === "cut") {
        mat.opacity = effectiveFlow ? 0.56 : 0.34;
        mat.blendType = BLEND_NORMAL;
        if (typeof mat.depthWrite === "boolean") mat.depthWrite = false;
        if (base && mat.emissive) {
          const boost = effectiveFlow ? 0.58 : 0.12;
          mat.emissive.set(base.diffuse[0] * boost, base.diffuse[1] * boost, base.diffuse[2] * boost);
        }
      } else {
        // solid 实体模式
        const targetOpacity = effectiveFlow ? originalOpacity : this.renderRules.pipe.idleOpacity;
        mat.opacity = targetOpacity;
        mat.blendType = targetOpacity < 1 ? BLEND_NORMAL : BLEND_NONE;
        if (typeof mat.depthWrite === "boolean") mat.depthWrite = targetOpacity >= 1;
        if (base && mat.emissive) {
          if (effectiveFlow) {
            mat.emissive.set(base.diffuse[0] * 0.08, base.diffuse[1] * 0.08, base.diffuse[2] * 0.08);
          } else {
            mat.emissive.set(base.emissive[0], base.emissive[1], base.emissive[2]);
          }
        }
      }
      mat.update?.();
    }
  }

  private refreshAllPipeMaterials(): void {
    for (const [nodeName, flowing] of this.pipeFlowState) {
      const entity = this.findEntity(nodeName);
      if (entity) this.applyPipeMaterialState(entity, flowing);
    }
    for (const entity of this.pipeEntities) {
      const explicit = entity.name ? this.pipeFlowState.get(entity.name) : undefined;
      this.applyPipeMaterialState(entity, explicit ?? true);
    }
  }

  setPipeFlowing(nodeName: string, flowing: boolean): void {
    const entity = this.findEntity(nodeName);
    if (!entity) return;
    const applied = this.pipeFlowState.get(nodeName);
    if (applied === flowing) return;
    this.pipeFlowState.set(nodeName, flowing);
    this.applyPipeMaterialState(entity, flowing);
  }

  setValveTint(nodeName: string, open: boolean): void {
    const rules = this.renderRules.valve;
    if (open || !rules.tintClosed) {
      this.tintStatus(nodeName, null);
      return;
    }
    this.tintStatus(nodeName, rules.closedColor);
  }

  tintStatus(nodeName: string, hex: string | null): void {
    const next = hex ?? "";
    if (this.tintState.get(nodeName) === next) return;
    const entity = this.findEntity(nodeName);
    if (!entity) return;
    this.tintState.set(nodeName, next);
    const color = hex ? new Color().fromString(hex) : null;
    const seen = new Set<object>();
    for (const mi of collectMeshes(entity)) {
      const mat = mi.material;
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      let origin = this.tintOriginal.get(mat);
      if (!origin) {
        const e = mat.emissive;
        const d = mat.diffuse;
        origin = {
          emissive: [e?.r ?? 0, e?.g ?? 0, e?.b ?? 0],
          diffuse: [d?.r ?? 0, d?.g ?? 0, d?.b ?? 0],
        };
        this.tintOriginal.set(mat, origin);
      }
      if (!color) {
        mat.emissive?.set(origin.emissive[0], origin.emissive[1], origin.emissive[2]);
        mat.diffuse?.set(origin.diffuse[0], origin.diffuse[1], origin.diffuse[2]);
      } else {
        mat.emissive?.set(color.r * 0.7, color.g * 0.7, color.b * 0.7);
        if (mat.diffuse) {
          const mix = 0.45;
          mat.diffuse.set(
            origin.diffuse[0] * (1 - mix) + color.r * mix,
            origin.diffuse[1] * (1 - mix) + color.g * mix,
            origin.diffuse[2] * (1 - mix) + color.b * mix,
          );
        }
      }
      mat.update?.();
    }
  }

  setSpin(nodeName: string, playing: boolean): void {
    if (this.spinState.get(nodeName) === playing) return;
    const entity = this.findEntity(nodeName);
    if (!entity) return;
    this.spinState.set(nodeName, playing);
    const named = collectSubtree(entity).filter((node) => node !== entity);
    const picked = new Set(pickSpinNodeNames(named.map((node) => node.name || "")));
    if (!playing) {
      for (const node of collectSubtree(entity)) {
        this.spinNodes.delete(node);
        if (!this.spinAutoPlayed.delete(node)) continue;
        const clip = this.spinClipByNode.get(node);
        if (clip) this.pauseClip(clip);
      }
      return;
    }
    for (const node of named) {
      if (!picked.has(node.name)) continue;
      if (this.spinAnimated.has(node)) {
        const clip = this.spinClipByNode.get(node);
        if (clip && !this.isClipManaged(clip)) {
          this.playClipDirect(clip);
          this.spinAutoPlayed.add(node);
        }
        continue;
      }
      const axis = this.spinAxisByNode.get(node) ?? FALLBACK_SPIN_AXIS;
      this.spinNodes.set(node, { axis, speed: 180 });
    }
  }

  private playClipDirect(clip: string): void {
    const layer = this.clipLayerRef.get(clip) as LayerPlayback | undefined;
    layer?.play?.(clip.split(".")[0]);
  }

  private pauseClip(clip: string): void {
    const layer = this.clipLayerRef.get(clip) as LayerPlayback | undefined;
    layer?.pause?.();
  }

  private isClipManaged(clip: string): boolean {
    if (this.animationState.has(clip)) return true;
    const tail = `:${clip}`;
    for (const key of this.animationState.keys()) {
      if (key.endsWith(tail)) return true;
    }
    return false;
  }

  /**
   * 6 态指示灯控制（对齐 hvac-3d-showcase SKILL §5.2 & scada3d-seed.json）：
   * running=#3CCF6A 常亮、standby=#6ACAA3 柔亮、idle=#8A96A3 熄灭、fault=#E05D61 闪烁、alarm=#F28C28 闪烁、maint=#DCB084。
   */
  setIndicator6State(nodeName: string, state: HvacLed6State): void {
    if (this.indicatorState.get(nodeName) === state) return;
    const entity = this.findEntity(nodeName);
    if (!entity) return;
    this.indicatorState.set(nodeName, state);
    const named = collectSubtree(entity).filter((node) => node !== entity);
    const picked = new Set(pickIndicatorNodeNames(named.map((node) => node.name || "")));
    const nodes = named.filter((node) => picked.has(node.name));
    const spec = LED_6STATE_SPEC[state];
    for (const node of nodes) {
      for (const mi of collectMeshes(node)) {
        const mat = mi.material;
        if (!mat?.emissive) continue;
        if (spec.blink) {
          this.blinkLedMats.set(mat, { rgb: spec.rgb, intensity: spec.intensity });
        } else {
          this.blinkLedMats.delete(mat);
        }
        mat.emissive.set(
          spec.rgb[0] * spec.intensity,
          spec.rgb[1] * spec.intensity,
          spec.rgb[2] * spec.intensity,
        );
        if (mat.diffuse && spec.intensity > 0) {
          mat.diffuse.set(spec.rgb[0], spec.rgb[1], spec.rgb[2]);
        }
        mat.update?.();
      }
    }
  }

  /** 向后兼容旧版布尔接口 */
  setIndicator(nodeName: string, on: boolean): void {
    this.setIndicator6State(nodeName, on ? "running" : "idle");
  }

  tickAnimations(dt: number): void {
    for (const [entity, motion] of this.spinNodes) {
      const degrees = motion.speed * dt;
      entity.rotateLocal(
        motion.axis[0] * degrees,
        motion.axis[1] * degrees,
        motion.axis[2] * degrees,
      );
    }
    for (const [entity, state] of this.swingNodes) {
      state.t += dt;
      const angle = Math.sin(state.t * 3) * (state.kind === "gauge" ? 20 : 40);
      if (state.kind === "gauge") {
        entity.setLocalEulerAngles(state.base[0] + angle, state.base[1], state.base[2]);
      } else {
        entity.setLocalEulerAngles(state.base[0], state.base[1] + angle, state.base[2]);
      }
    }
    if (this.blinkLedMats.size > 0) {
      this.blinkPhase += dt * 6;
      const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(this.blinkPhase));
      for (const [rawMat, spec] of this.blinkLedMats) {
        const mat = rawMat as TintableMaterial;
        if (!mat.emissive) continue;
        const k = spec.intensity * pulse;
        mat.emissive.set(spec.rgb[0] * k, spec.rgb[1] * k, spec.rgb[2] * k);
        mat.update?.();
      }
    }
  }

  setSwing(nodeName: string, playing: boolean, kind: "gauge" | "door"): void {
    const next = `${playing ? "1" : "0"}:${kind}`;
    if (this.swingState.get(nodeName) === next) return;
    const entity = this.findEntity(nodeName);
    if (!entity) return;
    this.swingState.set(nodeName, next);
    const named = collectSubtree(entity).filter((node) => node !== entity);
    const picked = new Set((kind === "gauge" ? pickGaugeNodeNames : pickDoorNodeNames)(named.map((node) => node.name || "")));
    const targets = named.filter((node) => picked.has(node.name));
    for (const node of targets) {
      if (playing) {
        const existing = this.swingNodes.get(node);
        if (existing) {
          existing.kind = kind;
          continue;
        }
        const euler = node.getLocalEulerAngles();
        this.swingNodes.set(node, { kind, t: 0, base: [euler.x, euler.y, euler.z] });
      } else {
        const state = this.swingNodes.get(node);
        if (state) node.setLocalEulerAngles(state.base[0], state.base[1], state.base[2]);
        this.swingNodes.delete(node);
      }
    }
    if (!playing) {
      for (const node of collectSubtree(entity)) {
        const state = this.swingNodes.get(node);
        if (!state) continue;
        node.setLocalEulerAngles(state.base[0], state.base[1], state.base[2]);
        this.swingNodes.delete(node);
      }
    }
  }

  playNamedAnimation(clip: string, play: boolean, ownerNode?: string): void {
    const key = ownerNode ? `${ownerNode}:${clip}` : clip;
    const isFlowClip = clip.endsWith("_flow");
    const effectivePlay = isFlowClip ? play && this.flowMasterEnabled : play;
    const prev = this.animationState.get(key);
    if (prev?.playing === play && (!isFlowClip || this.flowMasterEnabled)) return;
    const root = this.model?.root;
    const app = this.app;
    if (!root || !app) return;
    this.animationState.set(key, { playing: play, kind: clip });
    const entity = resolveClipEntity(clip, ownerNode, this) ?? root;
    const anim = entity as unknown as {
      anim?: {
        findLayer?: (name: string) => LayerPlayback | null;
        baseLayer?: LayerPlayback;
      };
      animation?: { play?: (name: string) => void; stop?: () => void };
    };
    try {
      const stored = this.clipLayerRef.get(clip) as LayerPlayback | undefined;
      const stateName = clip.split(".")[0];
      const layerName = this.clipLayer.get(clip) ?? null;
      const layer = (layerName ? anim.anim?.findLayer?.(layerName) : null)
        ?? anim.anim?.findLayer?.(clip)
        ?? null;
      if (effectivePlay) {
        if (stored?.play) stored.play(stateName);
        else if (layer?.play) layer.play(stateName);
        else anim.anim?.baseLayer?.play?.(stateName);
        anim.animation?.play?.(clip);
      } else {
        if (stored?.pause) stored.pause();
        else if (layer?.pause) layer.pause();
        else anim.anim?.baseLayer?.pause?.();
        anim.animation?.stop?.();
      }
    } catch {
      if (!this.animWarned.has(clip)) {
        this.animWarned.add(clip);
        console.warn(`[engine] 动画片段播放失败：${clip}（节点 ${entity.name}）`);
      }
    }
  }

  getStats(): EngineStats {
    const app = this.app;
    const stats = app?.stats as
      | {
          frame?: { fps?: number; ms?: number };
          drawCalls?: number | { total?: number };
          triangles?: number | { total?: number };
        }
      | undefined;
    return {
      fps: Math.round(stats?.frame?.fps ?? 0),
      ms: Number((stats?.frame?.ms ?? 0).toFixed(1)),
      drawCalls: readStatCount(stats?.drawCalls),
      triangles: readStatCount(stats?.triangles),
    };
  }

  private fitCameraToModel(root: Entity): void {
    const rootNode = this.app?.root;
    if (!rootNode || typeof rootNode.findComponents !== "function") return;
    let cameras: Array<{ entity: Entity }> = [];
    try {
      cameras = rootNode.findComponents("camera") as Array<{ entity: Entity }>;
    } catch {
      return;
    }
    const camera = cameras[0]?.entity;
    if (!camera) return;
    const box = aabbOf(root);
    if (!box) {
      const [px, py, pz] = DEFAULT_ENGINE_CONFIG.cameraPosition;
      camera.setPosition(px, py, pz);
      camera.lookAt(0, 0, 0);
      syncOrbitCamera(camera, new Vec3(0, 0, 0), Math.hypot(px, py, pz));
      return;
    }
    const cx = (box.min[0] + box.max[0]) / 2;
    const cy = (box.min[1] + box.max[1]) / 2;
    const cz = (box.min[2] + box.max[2]) / 2;
    const dx = box.max[0] - box.min[0];
    const dy = box.max[1] - box.min[1];
    const dz = box.max[2] - box.min[2];
    const radius = Math.max(Math.hypot(dx, dy, dz) / 2, 1);
    const fov = (DEFAULT_ENGINE_CONFIG.fov * Math.PI) / 180;
    const factor = DEFAULT_ENGINE_CONFIG.fitDistanceFactor ?? 1.24;
    const dist = (radius / Math.sin(fov / 2)) * factor;
    const az = (DEFAULT_ENGINE_CONFIG.cameraAzimuthDeg * Math.PI) / 180;
    const el = (DEFAULT_ENGINE_CONFIG.cameraElevationDeg * Math.PI) / 180;
    camera.setPosition(
      cx + dist * Math.cos(el) * Math.sin(az),
      cy + dist * Math.sin(el),
      cz + dist * Math.cos(el) * Math.cos(az),
    );
    camera.lookAt(cx, cy, cz);
    syncOrbitCamera(camera, new Vec3(cx, cy, cz), dist);
  }

  worldToScreen(nodeName: string): { x: number; y: number; z: number; visible: boolean } | null {
    const app = this.app;
    const rootNode = app?.root;
    const entity = this.findEntity(nodeName);
    if (!rootNode || typeof rootNode.findComponents !== "function" || !entity || !entity.enabled) return null;
    // 若处于单体隔离模式，非当前隔离设备不投影悬浮铭牌，保持画面极致纯净
    if (this.isolatedNode && this.isolatedNode !== nodeName) return null;
    const cameras = rootNode.findComponents("camera") as Array<{
      entity?: { name?: string; enabled?: boolean };
      enabled?: boolean;
      worldToScreen?: (world: Vec3, screen?: Vec3) => Vec3;
    }>;
    const camera =
      cameras.find((item) => item.entity?.name === "camera" && item.worldToScreen) ||
      [...cameras].reverse().find((item) => item.worldToScreen && item.enabled !== false && item.entity?.enabled !== false) ||
      cameras.find((item) => item.worldToScreen);
    if (!camera?.worldToScreen) return null;
    const box = aabbOf(entity);
    const world = new Vec3();
    if (box) {
      world.set((box.min[0] + box.max[0]) / 2, box.max[1] + Math.max((box.max[1] - box.min[1]) * 0.08, 0.15), (box.min[2] + box.max[2]) / 2);
    } else {
      const p = entity.getPosition();
      world.set(p.x, p.y + 0.4, p.z);
    }
    const screen = camera.worldToScreen(world, new Vec3());
    const canvas = app.graphicsDevice.canvas as HTMLCanvasElement;
    const w = canvas.clientWidth || canvas.width;
    const h = canvas.clientHeight || canvas.height;
    const inFront = Number.isFinite(screen.z) && screen.z > 0;
    return {
      x: screen.x,
      y: screen.y,
      z: screen.z,
      visible: inFront && screen.x >= -48 && screen.x <= w + 48 && screen.y >= -48 && screen.y <= h + 48,
    };
  }
}

if (import.meta.env?.DEV && typeof globalThis !== "undefined") {
  (globalThis as Record<string, unknown>).__idtEngine = EngineManager.instance;
}

function readStatCount(value: number | { total?: number } | undefined): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && typeof value.total === "number") return value.total;
  return 0;
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function collectSubtree(entity: Entity): Entity[] {
  const out: Entity[] = [];
  const walk = (node: Entity) => {
    out.push(node);
    for (const child of node.children) walk(child as Entity);
  };
  walk(entity);
  return out;
}

function syncOrbitCamera(camera: Entity, target: Vec3, distance: number): boolean {
  const script = (camera as unknown as { script?: { orbitCamera?: OrbitLike; get?: (name: string) => OrbitLike } }).script;
  const orbit = script?.orbitCamera ?? script?.get?.("orbitCamera");
  if (!orbit) return false;
  if (typeof orbit.distanceMin === "number" && orbit.distanceMin > 1) {
    orbit.distanceMin = 1;
  }
  if (typeof orbit.distanceMax === "number" && (orbit.distanceMax <= 0 || distance > orbit.distanceMax)) {
    orbit.distanceMax = Math.max(distance * 1.5, 2000);
  }
  if (typeof orbit.resetAndLookAtPoint === "function") {
    orbit.resetAndLookAtPoint(camera.getPosition(), target);
    if (typeof orbit.distance === "number") orbit.distance = distance;
    return true;
  }
  if (orbit.pivotPoint && typeof orbit.pivotPoint.copy === "function") {
    orbit.pivotPoint.copy(target);
  } else {
    orbit.pivotPoint = target.clone();
  }
  const quat = camera.getRotation();
  const yaw = typeof orbit._calcYaw === "function" ? orbit._calcYaw(quat) : DEFAULT_ENGINE_CONFIG.cameraAzimuthDeg;
  const pitch = typeof orbit._calcPitch === "function"
    ? orbit._calcPitch(quat, yaw)
    : -DEFAULT_ENGINE_CONFIG.cameraElevationDeg;
  if (typeof orbit.reset === "function") {
    orbit.reset(yaw, pitch, distance);
  } else {
    orbit.yaw = yaw;
    orbit.pitch = pitch;
    orbit.distance = distance;
  }
  orbit._updatePosition?.();
  return true;
}

interface OrbitLike {
  distanceMin?: number;
  distanceMax?: number;
  pivotPoint?: { copy?: (v: Vec3) => void; clone?: () => Vec3 } & Vec3;
  yaw?: number;
  pitch?: number;
  distance?: number;
  reset?: (yaw: number, pitch: number, distance: number) => void;
  resetAndLookAtPoint?: (resetPoint: Vec3, lookAtPoint: Vec3) => void;
  _updatePosition?: () => void;
  _calcYaw?: (quat: unknown) => number;
  _calcPitch?: (quat: unknown, yaw: number) => number;
}

function enableMeshShadows(entity: Entity): void {
  const walk = (node: Entity) => {
    const render = (node as unknown as {
      render?: { castShadows?: boolean; receiveShadows?: boolean; meshInstances?: Array<{ castShadow?: boolean; receiveShadow?: boolean }> };
    }).render;
    if (render) {
      render.castShadows = true;
      render.receiveShadows = true;
      for (const mi of render.meshInstances ?? []) {
        mi.castShadow = true;
        mi.receiveShadow = true;
      }
    }
    for (const child of node.children) walk(child as Entity);
  };
  walk(entity);
}

interface TintableMaterial {
  emissive?: { r: number; g: number; b: number; set: (r: number, g: number, b: number) => void };
  diffuse?: { r: number; g: number; b: number; set: (r: number, g: number, b: number) => void };
  opacity?: number;
  readonly transparent?: boolean;
  blendType?: number;
  depthWrite?: boolean;
  metalness?: number;
  gloss?: number;
  clone?: () => TintableMaterial;
  update?: () => void;
}

function collectMeshes(entity: Entity): Array<{ material?: TintableMaterial }> {
  const result: Array<{ material?: TintableMaterial }> = [];
  const walk = (node: Entity) => {
    const render = (node as unknown as { render?: { meshInstances?: Array<{ material?: TintableMaterial }> } }).render;
    if (render?.meshInstances) result.push(...render.meshInstances);
    for (const child of node.children) walk(child as Entity);
  };
  walk(entity);
  return result;
}

function mergeEntityBoxes(entities: Entity[]): { min: [number, number, number]; max: [number, number, number] } | null {
  let found = false;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const ent of entities) {
    const b = aabbOf(ent);
    if (!b) continue;
    found = true;
    min[0] = Math.min(min[0], b.min[0]);
    min[1] = Math.min(min[1], b.min[1]);
    min[2] = Math.min(min[2], b.min[2]);
    max[0] = Math.max(max[0], b.max[0]);
    max[1] = Math.max(max[1], b.max[1]);
    max[2] = Math.max(max[2], b.max[2]);
  }
  return found ? { min, max } : null;
}

function aabbOf(root: Entity): { min: [number, number, number]; max: [number, number, number] } | null {
  let found = false;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const mergeBox = (box?: { center?: { x: number; y: number; z: number }; halfExtents?: { x: number; y: number; z: number } } | null) => {
    const c = box?.center;
    const h = box?.halfExtents;
    if (!c || !h) return;
    if (!Number.isFinite(c.x) || !Number.isFinite(h.x)) return;
    found = true;
    min[0] = Math.min(min[0], c.x - h.x);
    min[1] = Math.min(min[1], c.y - h.y);
    min[2] = Math.min(min[2], c.z - h.z);
    max[0] = Math.max(max[0], c.x + h.x);
    max[1] = Math.max(max[1], c.y + h.y);
    max[2] = Math.max(max[2], c.z + h.z);
  };
  const walk = (node: Entity) => {
    const typed = node as unknown as {
      render?: {
        meshInstances?: Array<{
          aabb?: { center?: { x: number; y: number; z: number }; halfExtents?: { x: number; y: number; z: number } };
        }>;
      };
      gsplat?: {
        customAabb?: { center?: { x: number; y: number; z: number }; halfExtents?: { x: number; y: number; z: number } };
        instance?: {
          meshInstance?: {
            aabb?: { center?: { x: number; y: number; z: number }; halfExtents?: { x: number; y: number; z: number } };
          };
        };
      };
    };
    for (const mi of typed.render?.meshInstances ?? []) {
      mergeBox(mi.aabb);
    }
    mergeBox(typed.gsplat?.instance?.meshInstance?.aabb ?? typed.gsplat?.customAabb);
    for (const child of node.children) walk(child as Entity);
  };
  walk(root);
  return found ? { min, max } : null;
}

function resolveClipEntity(clip: string, ownerNode: string | undefined, engine: EngineManager): Entity | undefined {
  if (ownerNode) {
    const owned = engine.findEntity(ownerNode);
    if (owned) return owned;
  }
  const byName = engine.model?.byName;
  if (!byName) return engine.model?.root;
  const exact = byName.get(clip);
  if (exact) return exact;
  const parts = clip.split("_");
  for (let i = parts.length - 1; i >= 1; i -= 1) {
    const key = parts.slice(0, i).join("_");
    const found = byName.get(key);
    if (found) return found;
  }
  return engine.model?.root;
}

const CLIP_SUFFIXES = [
  "flow",
  "spin_fan",
  "blink_led",
  "swing_gauge",
  "swing_door",
  "open",
  "close",
  "on",
  "off",
] as const;

export function stripClipSuffix(clip: string): string | null {
  for (const suffix of CLIP_SUFFIXES) {
    const tail = `_${suffix}`;
    if (clip.length > tail.length && clip.endsWith(tail)) {
      return clip.slice(0, -tail.length);
    }
  }
  return null;
}

function attachModelAnimations(
  app: Application,
  asset: Asset,
  byName: Map<string, Entity>,
  ctx: AnimAttachContext,
): void {
  const { clipLayer, clipLayerRef, spinAnimated, spinAxisByNode, spinClipByNode, flowSpeed } = ctx;
  const prefix = `${asset.name}/animation/`;
  const tracks = app.assets.filter(
    (item) => item.type === "animation" && item.name.startsWith(prefix) && Boolean(item.resource),
  );
  if (!tracks.length) return;

  const byEntity = new Map<Entity, Array<{ clip: string; track: AnimTrackLike }>>();
  const missing: string[] = [];
  let spinClips = 0;
  const spinAxisVotes = new Map<string, number>();
  for (const trackAsset of tracks) {
    const track = trackAsset.resource as AnimTrackLike;
    const clip = track?.name ?? track?._name;
    if (!clip) continue;
    const targetEntities = trackTargetNames(track)
      .map((name) => byName.get(name))
      .filter((item): item is Entity => Boolean(item));
    const entity =
      nearestCommonAncestor(targetEntities) ?? byName.get(stripClipSuffix(clip) ?? "");
    if (!entity) {
      missing.push(clip);
      continue;
    }
    const list = byEntity.get(entity) ?? [];
    list.push({ clip, track });
    byEntity.set(entity, list);

    if (!isSpinClip(clip)) continue;
    spinClips += 1;
    const axis = inferSpinAxis(track);
    if (axis) {
      const key = axis.map((item) => item.toFixed(2)).join(",");
      spinAxisVotes.set(key, (spinAxisVotes.get(key) ?? 0) + 1);
    }
    for (const name of trackTargetNames(track)) {
      const target = byName.get(name);
      if (!target) continue;
      spinAnimated.add(target);
      spinClipByNode.set(target, clip);
      if (axis) spinAxisByNode.set(target, axis);
    }
  }
  if (missing.length) {
    console.warn(
      `[engine] ${missing.length} 段动画找不到挂载节点，已跳过：${missing.slice(0, 5).join("、")}${missing.length > 5 ? "…" : ""}`,
    );
  }

  let attached = 0;
  for (const [entity, clips] of byEntity) {
    try {
      if (!entity.anim) entity.addComponent("anim", { activate: true });
      const anim = entity.anim as unknown as {
        assignAnimation: (nodePath: string, track: unknown, layerName?: string, speed?: number, loop?: boolean) => void;
        addLayer: (name: string, weight?: number) => unknown;
        findLayer?: (name: string) => LayerPlayback | null;
        baseLayer?: LayerPlayback;
      };

      const [first, ...rest] = clips;
      if (!first) continue;
      const speedFor = (clip: string) => (clip.endsWith("_flow") ? flowSpeed : 1);
      anim.assignAnimation(first.clip, first.track, undefined, speedFor(first.clip));
      anim.baseLayer?.pause?.();
      clipLayer.set(first.clip, "Base");
      if (anim.baseLayer) clipLayerRef.set(first.clip, anim.baseLayer);
      attached += 1;

      for (const item of rest) {
        anim.addLayer(item.clip, 1);
        anim.assignAnimation(item.clip, item.track, item.clip, speedFor(item.clip));
        clipLayer.set(item.clip, item.clip);
        const created = anim.findLayer?.(item.clip);
        if (created) clipLayerRef.set(item.clip, created);
        attached += 1;
      }
      for (const item of rest) {
        anim.findLayer?.(item.clip)?.pause?.();
      }
    } catch {
      /* 单台设备失败不影响其余 */
    }
  }
  if (attached) {
    const axisNote = spinClips
      ? `，其中 ${spinClips} 段转动动画（轴 ${[...spinAxisVotes.keys()].join(" / ") || "未能推断"}）`
      : "";
    console.info(
      `[engine] 已为 ${attached} 段 GLB 动画挂载播放器（${byEntity.size} 个挂载点${axisNote}）`,
    );

    for (const [clip, layer] of clipLayerRef) {
      if (!clip.endsWith("_flow")) continue;
      try {
        const st = (layer as { _controller?: { _states?: Record<string, { speed?: number }> } })
          ?._controller?._states;
        if (st) for (const state of Object.values(st)) state.speed = flowSpeed;
      } catch {
        /* 维持原速 */
      }
    }
  }
}

export interface ResolvedRenderRules {
  pipe: { flowSpeed: number; idleOpacity: number };
  valve: { openColor: string; closedColor: string; tintClosed: boolean };
  device: { statusRing: boolean; staleFadeMs: number };
}

export function mergeRenderRules(
  raw?: {
    pipe?: { flowSpeed?: number; idleOpacity?: number };
    valve?: { openColor?: string; closedColor?: string; tintClosed?: boolean };
    device?: { statusRing?: boolean; staleFadeMs?: number };
  } | null,
): ResolvedRenderRules {
  const clamp = (v: number | undefined, lo: number, hi: number, dflt: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
  return {
    pipe: {
      flowSpeed: clamp(raw?.pipe?.flowSpeed, 0.1, 4, DEFAULT_RENDER_RULES.pipe.flowSpeed),
      idleOpacity: clamp(raw?.pipe?.idleOpacity, 0.1, 1, DEFAULT_RENDER_RULES.pipe.idleOpacity),
    },
    valve: {
      openColor: raw?.valve?.openColor || DEFAULT_RENDER_RULES.valve.openColor,
      closedColor: raw?.valve?.closedColor || DEFAULT_RENDER_RULES.valve.closedColor,
      tintClosed: raw?.valve?.tintClosed ?? DEFAULT_RENDER_RULES.valve.tintClosed,
    },
    device: {
      statusRing: raw?.device?.statusRing ?? DEFAULT_RENDER_RULES.device.statusRing,
      staleFadeMs: clamp(raw?.device?.staleFadeMs, 0, 86_400_000, DEFAULT_RENDER_RULES.device.staleFadeMs),
    },
  };
}
