import * as pc from "playcanvas";
import { assetUrl } from "../config/asset-base";
import type { CameraPose, Scene3DItem, SpatialProxy } from "../core/schema";
import { stripUrlHash } from "../utils/gsplat-converter";

/**
 * LRU scene resource manager to prevent WebGL / GLB VRAM exhaustion across multi-scene switches.
 */
export class LruSceneCache {
  private order: string[] = [];
  private maxSize: number;

  constructor(maxSize = 3) {
    this.maxSize = Math.max(1, maxSize);
  }

  setMaxSize(maxSize: number): void {
    this.maxSize = Math.max(1, maxSize);
  }

  touch(sceneId: string): { evicted: string[]; activeList: string[] } {
    this.order = this.order.filter((id) => id !== sceneId);
    this.order.unshift(sceneId);
    const evicted: string[] = [];
    while (this.order.length > this.maxSize) {
      const removed = this.order.pop();
      if (removed) evicted.push(removed);
    }
    return { evicted, activeList: [...this.order] };
  }
}

interface ProxyVisualEntry {
  proxy: SpatialProxy;
  entity: pc.Entity;
  material: pc.StandardMaterial;
}

interface GlbNodeBounds {
  nodeName: string;
  entity: pc.Entity;
  min: [number, number, number];
  max: [number, number, number];
}

const GLB_PICK_ROOT_RE = /^(?:Bldg_[A-Za-z0-9_-]+|[1-9]|立式管道离心泵(?:_\d+)?|PLC控制柜(?:_\d+)?)$/;

function collectEntityAabb(root: pc.Entity): { min: [number, number, number]; max: [number, number, number] } | null {
  let found = false;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const walk = (node: pc.Entity) => {
    const mis = node.render?.meshInstances ?? [];
    for (const mi of mis) {
      const box = mi.aabb;
      if (!box) continue;
      found = true;
      min[0] = Math.min(min[0], box.center.x - box.halfExtents.x);
      min[1] = Math.min(min[1], box.center.y - box.halfExtents.y);
      min[2] = Math.min(min[2], box.center.z - box.halfExtents.z);
      max[0] = Math.max(max[0], box.center.x + box.halfExtents.x);
      max[1] = Math.max(max[1], box.center.y + box.halfExtents.y);
      max[2] = Math.max(max[2], box.center.z + box.halfExtents.z);
    }
    for (const ch of node.children) walk(ch as pc.Entity);
  };
  walk(root);
  return found ? { min, max } : null;
}

/**
 * Pure GLB PlayCanvas Hybrid Engine:
 * 1. Loads standard `.glb` binary models (`shanxi_5th_hospital.glb`, `tianjiao.glb`) and auto-frames camera
 * 2. Drives `tianjiao.glb` embedded `spin_fan` rotors & alarm highlights from live telemetry
 * 3. Supports ray-picking GLB buildings (`Bldg_HVAC_*` portal drilldown) & HMI equipment (`1`..`9`, pumps, PLC)
 */
export class PlayCanvas3DGSEngine {
  private app: pc.Application;
  private cameraEntity: pc.Entity;
  private sceneRoot: pc.Entity;
  private proxies: ProxyVisualEntry[] = [];
  private glbPickTargets: GlbNodeBounds[] = [];
  private glbByName = new Map<string, pc.Entity>();
  private fanRotors = new Map<number, pc.Entity[]>();
  private runningModules = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  private lru: LruSceneCache;
  private targetCamPos = new pc.Vec3(0, 28, 48);
  private targetLookAt = new pc.Vec3(0, 1.5, 0);
  private currentLookAt = new pc.Vec3(0, 1.5, 0);
  private onPickProxy?: (proxy: SpatialProxy) => void;
  private onPickGlbNode?: (nodeName: string) => void;
  private resizeObserver: ResizeObserver;
  private dragging = false;
  private dragMoved = false;
  private lastMouse = { x: 0, y: 0 };
  private loadGeneration = 0;
  private destroyed = false;
  private activeGlbAsset: pc.Asset | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    lruMaxScenes: number,
    onPickProxy?: (proxy: SpatialProxy) => void,
    onPickGlbNode?: (nodeName: string) => void,
  ) {
    this.lru = new LruSceneCache(lruMaxScenes);
    this.onPickProxy = onPickProxy;
    this.onPickGlbNode = onPickGlbNode;

    this.app = new pc.Application(canvas, {
      graphicsDeviceOptions: { antialias: true, alpha: false },
    });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.start();

    this.cameraEntity = new pc.Entity("main-camera");
    this.cameraEntity.addComponent("camera", {
      clearColor: new pc.Color(0.03, 0.06, 0.12, 1),
      fov: 45,
      nearClip: 0.2,
      farClip: 900,
    });
    this.cameraEntity.setPosition(0, 28, 48);
    this.cameraEntity.lookAt(0, 1.5, 0);
    this.app.root.addChild(this.cameraEntity);

    const light = new pc.Entity("sun-light");
    light.addComponent("light", {
      type: "directional",
      color: new pc.Color(1, 0.98, 0.92),
      intensity: 1.55,
    });
    light.setEulerAngles(45, 35, 0);
    this.app.root.addChild(light);

    const fillLight = new pc.Entity("fill-light");
    fillLight.addComponent("light", {
      type: "directional",
      color: new pc.Color(0.55, 0.78, 1.0),
      intensity: 0.62,
    });
    fillLight.setEulerAngles(-35, -140, 0);
    this.app.root.addChild(fillLight);

    this.sceneRoot = new pc.Entity("scene-root");
    this.app.root.addChild(this.sceneRoot);

    this.app.on("update", (dt: number) => {
      const alpha = Math.min(1, dt * 5.0);
      const pos = this.cameraEntity.getPosition().clone().lerp(this.cameraEntity.getPosition(), this.targetCamPos, alpha);
      this.cameraEntity.setPosition(pos);
      this.currentLookAt.lerp(this.currentLookAt, this.targetLookAt, alpha);
      this.cameraEntity.lookAt(this.currentLookAt);

      // Spin axial fan rotors on running chiller modules (Y-axis normal)
      for (const [modIdx, rotors] of this.fanRotors.entries()) {
        if (!this.runningModules.has(modIdx)) continue;
        for (const r of rotors) {
          r.rotateLocal(0, dt * 420, 0);
        }
      }
    });

    this.canvas.addEventListener("mousedown", this.handleMouseDown);
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("mouseup", this.handleMouseUp);
    this.canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    this.canvas.addEventListener("click", this.handleCanvasClick);

    this.resizeObserver = new ResizeObserver(() => {
      if (this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0) {
        this.app.resizeCanvas(this.canvas.clientWidth, this.canvas.clientHeight);
      }
    });
    this.resizeObserver.observe(this.canvas);
  }

  loadScene(scene: Scene3DItem): string[] {
    const generation = ++this.loadGeneration;
    const { activeList } = this.lru.touch(scene.id);

    while (this.sceneRoot.children.length > 0) {
      const firstChild = this.sceneRoot.children[0];
      if (!firstChild) break;
      firstChild.destroy();
    }
    this.activeGlbAsset?.unload();
    this.activeGlbAsset = null;
    this.proxies = [];
    this.glbPickTargets = [];
    this.glbByName.clear();
    this.fanRotors.clear();

    const modelUrl = scene.modelUrl || scene.splatUrl;
    const isGlb = Boolean(modelUrl && (scene.modelType === "glb" || modelUrl.toLowerCase().endsWith(".glb")));

    if (isGlb && modelUrl) {
      this.app.assets.loadFromUrl(assetUrl(stripUrlHash(modelUrl)), "container", (err, asset) => {
        if (err || !asset || !asset.resource) return;
        // 场景切换后旧请求可能晚到。忽略并卸载迟到资源，避免旧模型重新挂回新场景。
        if (this.destroyed || generation !== this.loadGeneration) {
          asset.unload();
          return;
        }
        this.activeGlbAsset = asset;
        const container = asset.resource as pc.ContainerResource;
        const glbEntity = container.instantiateRenderEntity();
        this.sceneRoot.addChild(glbEntity);

        const walk = (e: pc.Entity) => {
          if (e.name) {
            this.glbByName.set(e.name, e);
            const fanMatch = /^([1-9])_spin_fan(?:_\d+)?$/.exec(e.name);
            if (fanMatch) {
              const idx = Number(fanMatch[1]);
              const list = this.fanRotors.get(idx) ?? [];
              list.push(e);
              this.fanRotors.set(idx, list);
            }
          }
          for (const ch of e.children) walk(ch as pc.Entity);
        };
        walk(glbEntity);

        // Wait 1 frame for world matrices & mesh AABBs to settle, then auto-fit camera & index pickable nodes
        requestAnimationFrame(() => {
          if (this.destroyed || generation !== this.loadGeneration || !glbEntity.parent) {
            if (glbEntity.parent) glbEntity.destroy();
            asset.unload();
            return;
          }
          const fullBox = collectEntityAabb(glbEntity);
          if (fullBox) {
            const cx = (fullBox.min[0] + fullBox.max[0]) * 0.5;
            const cy = (fullBox.min[1] + fullBox.max[1]) * 0.5;
            const cz = (fullBox.min[2] + fullBox.max[2]) * 0.5;
            const span = Math.max(
              fullBox.max[0] - fullBox.min[0],
              fullBox.max[1] - fullBox.min[1],
              fullBox.max[2] - fullBox.min[2],
              2,
            );
            const dist = span * 0.92;
            this.targetLookAt.set(cx, cy, cz);
            this.currentLookAt.set(cx, cy, cz);
            this.targetCamPos.set(cx + dist * 0.56, cy + dist * 0.52, cz + dist * 0.72);
            this.cameraEntity.setPosition(this.targetCamPos);
            this.cameraEntity.lookAt(this.currentLookAt);
          }

          this.glbPickTargets = [];
          for (const [name, ent] of this.glbByName.entries()) {
            if (GLB_PICK_ROOT_RE.test(name)) {
              const b = collectEntityAabb(ent);
              if (b) this.glbPickTargets.push({ nodeName: name, entity: ent, min: b.min, max: b.max });
            }
          }
        });
      });
    } else {
      // Fallback spatial proxy visualization only when no GLB model URL is bound
      for (const proxy of scene.spatialProxies) {
        const box = new pc.Entity(proxy.id);
        box.addComponent("render", { type: proxy.shape === "sphere" ? "sphere" : "box" });
        box.setPosition(proxy.position[0], proxy.position[1], proxy.position[2]);
        box.setEulerAngles(proxy.rotation[0], proxy.rotation[1], proxy.rotation[2]);
        box.setLocalScale(proxy.scale[0], proxy.scale[1], proxy.scale[2]);

        const mat = new pc.StandardMaterial();
        mat.diffuse = proxy.entityType === "DEVICE" ? new pc.Color(0.15, 0.72, 0.95) : new pc.Color(0.18, 0.78, 0.52);
        mat.opacity = 0.76;
        mat.blendType = pc.BLEND_NORMAL;
        mat.update();
        if (box.render) {
          box.render.meshInstances.forEach((mi) => (mi.material = mat));
        }
        this.sceneRoot.addChild(box);
        this.proxies.push({ proxy, entity: box, material: mat });
      }
      this.flyTo(scene.camera);
    }

    return activeList;
  }

  flyTo(pose: CameraPose): void {
    this.targetCamPos.set(pose.position[0], pose.position[1], pose.position[2]);
    this.targetLookAt.set(pose.target[0], pose.target[1], pose.target[2]);
    if (this.cameraEntity.camera) {
      this.cameraEntity.camera.fov = pose.fov;
    }
  }

  syncEquipmentTelemetry(runningByModule: Map<number, boolean>): void {
    if (runningByModule.size === 0) return;
    this.runningModules.clear();
    for (const [idx, isRun] of runningByModule.entries()) {
      if (isRun) this.runningModules.add(idx);
    }
  }

  updateHighlights(selectedEntityId: string | null, alarmedEntityIds: Set<string>): void {
    for (const entry of this.proxies) {
      const isAlarm = alarmedEntityIds.has(entry.proxy.entityId);
      const isSelected = selectedEntityId === entry.proxy.entityId;
      if (isAlarm) {
        entry.material.diffuse = new pc.Color(0.95, 0.22, 0.25);
        entry.material.emissive = new pc.Color(0.55, 0.05, 0.05);
      } else if (isSelected) {
        entry.material.diffuse = new pc.Color(0.98, 0.75, 0.15);
        entry.material.emissive = new pc.Color(0.35, 0.25, 0.02);
      } else {
        entry.material.diffuse =
          entry.proxy.entityType === "DEVICE" ? new pc.Color(0.15, 0.72, 0.95) : new pc.Color(0.18, 0.78, 0.52);
        entry.material.emissive = new pc.Color(0, 0, 0);
      }
      entry.material.update();
    }
  }

  private handleMouseDown = (ev: MouseEvent): void => {
    this.dragging = true;
    this.dragMoved = false;
    this.lastMouse = { x: ev.clientX, y: ev.clientY };
  };

  private handleMouseMove = (ev: MouseEvent): void => {
    if (!this.dragging) return;
    const dx = ev.clientX - this.lastMouse.x;
    const dy = ev.clientY - this.lastMouse.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) this.dragMoved = true;
    this.lastMouse = { x: ev.clientX, y: ev.clientY };

    const offset = this.targetCamPos.clone().sub(this.targetLookAt);
    const radius = Math.max(3, offset.length());
    const yaw = Math.atan2(offset.x, offset.z) - dx * 0.008;
    let pitch = Math.asin(Math.max(-0.95, Math.min(0.95, offset.y / radius))) + dy * 0.006;
    pitch = Math.max(0.06, Math.min(1.35, pitch));
    this.targetCamPos.set(
      this.targetLookAt.x + radius * Math.cos(pitch) * Math.sin(yaw),
      this.targetLookAt.y + radius * Math.sin(pitch),
      this.targetLookAt.z + radius * Math.cos(pitch) * Math.cos(yaw),
    );
  };

  private handleMouseUp = (): void => {
    this.dragging = false;
  };

  private handleWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    const offset = this.targetCamPos.clone().sub(this.targetLookAt);
    const nextLen = Math.max(3, Math.min(480, offset.length() * (1 + ev.deltaY * 0.001)));
    offset.normalize().mulScalar(nextLen);
    this.targetCamPos.copy(this.targetLookAt).add(offset);
  };

  private rayHitsBox(
    origin: pc.Vec3,
    dir: pc.Vec3,
    bMin: [number, number, number],
    bMax: [number, number, number],
  ): number | null {
    let tmin = -Infinity;
    let tmax = Infinity;
    const o = [origin.x, origin.y, origin.z];
    const d = [dir.x, dir.y, dir.z];
    for (let i = 0; i < 3; i += 1) {
      if (Math.abs(d[i]!) < 1e-6) {
        if (o[i]! < bMin[i]! || o[i]! > bMax[i]!) return null;
      } else {
        let t1 = (bMin[i]! - o[i]!) / d[i]!;
        let t2 = (bMax[i]! - o[i]!) / d[i]!;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return null;
      }
    }
    return tmax >= 0 ? Math.max(0, tmin) : null;
  }

  private handleCanvasClick = (ev: MouseEvent): void => {
    if (this.dragMoved) return;
    const cam = this.cameraEntity.camera;
    if (!cam) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;

    const from = cam.screenToWorld(x, y, cam.nearClip);
    const to = cam.screenToWorld(x, y, cam.farClip);
    const dir = to.clone().sub(from).normalize();

    if (this.glbPickTargets.length > 0) {
      let bestNode: GlbNodeBounds | null = null;
      let bestT = Infinity;
      for (const item of this.glbPickTargets) {
        const t = this.rayHitsBox(from, dir, item.min, item.max);
        if (t !== null && t < bestT) {
          bestT = t;
          bestNode = item;
        }
      }
      if (bestNode) {
        const cx = (bestNode.min[0] + bestNode.max[0]) * 0.5;
        const cy = (bestNode.min[1] + bestNode.max[1]) * 0.5;
        const cz = (bestNode.min[2] + bestNode.max[2]) * 0.5;
        const span = Math.max(
          bestNode.max[0] - bestNode.min[0],
          bestNode.max[1] - bestNode.min[1],
          bestNode.max[2] - bestNode.min[2],
          2,
        );
        this.targetLookAt.set(cx, cy, cz);
        this.targetCamPos.set(cx + span * 1.15, cy + span * 0.95, cz + span * 1.35);
        this.onPickGlbNode?.(bestNode.nodeName);
        return;
      }
    }

    let best: ProxyVisualEntry | null = null;
    let bestDist = Infinity;

    for (const entry of this.proxies) {
      const pos = entry.entity.getPosition();
      const scale = entry.entity.getLocalScale();
      const radius = Math.max(scale.x, scale.y, scale.z) * 0.65;
      const oc = pos.clone().sub(from);
      const t = oc.dot(dir);
      if (t <= 0) continue;
      const closest = from.clone().add(dir.clone().mulScalar(t));
      if (closest.distance(pos) <= radius && t < bestDist) {
        bestDist = t;
        best = entry;
      }
    }

    if (best) {
      if (best.proxy.focusCamera) this.flyTo(best.proxy.focusCamera);
      this.onPickProxy?.(best.proxy);
    }
  };

  destroy(): void {
    this.destroyed = true;
    this.loadGeneration += 1;
    this.canvas.removeEventListener("mousedown", this.handleMouseDown);
    window.removeEventListener("mousemove", this.handleMouseMove);
    window.removeEventListener("mouseup", this.handleMouseUp);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.canvas.removeEventListener("click", this.handleCanvasClick);
    this.resizeObserver.disconnect();
    this.activeGlbAsset?.unload();
    this.activeGlbAsset = null;
    this.app.destroy();
  }
}
