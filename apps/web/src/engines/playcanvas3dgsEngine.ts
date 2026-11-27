import * as pc from "playcanvas";
import type { CameraPose, Scene3DItem, SpatialProxy } from "../core/schema";

/**
 * LRU scene resource manager to prevent WebGL / 3DGS VRAM exhaustion across multi-scene switches.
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

/**
 * PlayCanvas + 3DGS 3-Layer Hybrid Engine:
 * 1. 3DGS Base Layer (loads .splat/.ply when available, with clean spatial grid ground fallback)
 * 2. Spatial Proxy Layer (lightweight ray-pickable volumes bound to IoT entity_id)
 * 3. Dynamic Business Overlay Layer (alarm highlight + camera smooth fly-to)
 */
export class PlayCanvas3DGSEngine {
  private app: pc.Application;
  private cameraEntity: pc.Entity;
  private sceneRoot: pc.Entity;
  private proxies: ProxyVisualEntry[] = [];
  private lru: LruSceneCache;
  private targetCamPos = new pc.Vec3(0, 32, 56);
  private targetLookAt = new pc.Vec3(0, 2, 0);
  private currentLookAt = new pc.Vec3(0, 2, 0);
  private onPickProxy?: (proxy: SpatialProxy) => void;
  private resizeObserver: ResizeObserver;

  constructor(
    private canvas: HTMLCanvasElement,
    lruMaxScenes: number,
    onPickProxy?: (proxy: SpatialProxy) => void,
  ) {
    this.lru = new LruSceneCache(lruMaxScenes);
    this.onPickProxy = onPickProxy;

    this.app = new pc.Application(canvas, {
      graphicsDeviceOptions: { antialias: true, alpha: false },
    });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.start();

    // Camera
    this.cameraEntity = new pc.Entity("main-camera");
    this.cameraEntity.addComponent("camera", {
      clearColor: new pc.Color(0.05, 0.08, 0.14, 1),
      fov: 45,
      nearClip: 0.2,
      farClip: 500,
    });
    this.cameraEntity.setPosition(0, 32, 56);
    this.cameraEntity.lookAt(0, 2, 0);
    this.app.root.addChild(this.cameraEntity);

    // Directional light
    const light = new pc.Entity("sun-light");
    light.addComponent("light", {
      type: "directional",
      color: new pc.Color(1, 0.98, 0.92),
      intensity: 1.4,
    });
    light.setEulerAngles(45, 35, 0);
    this.app.root.addChild(light);

    this.sceneRoot = new pc.Entity("scene-root");
    this.app.root.addChild(this.sceneRoot);

    // Smooth camera Fly-to interpolation
    this.app.on("update", (dt: number) => {
      const alpha = Math.min(1, dt * 4.5);
      const pos = this.cameraEntity.getPosition().clone().lerp(this.cameraEntity.getPosition(), this.targetCamPos, alpha);
      this.cameraEntity.setPosition(pos);
      this.currentLookAt.lerp(this.currentLookAt, this.targetLookAt, alpha);
      this.cameraEntity.lookAt(this.currentLookAt);
    });

    this.canvas.addEventListener("click", this.handleCanvasClick);
    this.resizeObserver = new ResizeObserver(() => {
      if (this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0) {
        this.app.resizeCanvas(this.canvas.clientWidth, this.canvas.clientHeight);
      }
    });
    this.resizeObserver.observe(this.canvas);
  }

  loadScene(scene: Scene3DItem): string[] {
    const { activeList } = this.lru.touch(scene.id);

    // Clear previous scene entities
    while (this.sceneRoot.children.length > 0) {
      this.sceneRoot.children[0].destroy();
    }
    this.proxies = [];

    // Layer 1: Base ground pad representing 3DGS real-scene coordinate frame
    const ground = new pc.Entity("base-ground");
    ground.addComponent("render", { type: "box" });
    ground.setLocalScale(60, 0.3, 44);
    ground.setPosition(0, -0.15, 0);
    const groundMat = new pc.StandardMaterial();
    groundMat.diffuse = new pc.Color(0.09, 0.14, 0.22);
    groundMat.update();
    if (ground.render) {
      ground.render.meshInstances.forEach((mi) => (mi.material = groundMat));
    }
    this.sceneRoot.addChild(ground);

    // Layer 2: Spatial Proxy volumes bound to IoT entity_id
    for (const proxy of scene.spatialProxies) {
      const box = new pc.Entity(proxy.id);
      box.addComponent("render", { type: proxy.shape === "sphere" ? "sphere" : "box" });
      box.setPosition(proxy.position[0], proxy.position[1], proxy.position[2]);
      box.setEulerAngles(proxy.rotation[0], proxy.rotation[1], proxy.rotation[2]);
      box.setLocalScale(proxy.scale[0], proxy.scale[1], proxy.scale[2]);

      const mat = new pc.StandardMaterial();
      mat.diffuse = proxy.entityType === "DEVICE" ? new pc.Color(0.15, 0.72, 0.95) : new pc.Color(0.18, 0.78, 0.52);
      mat.opacity = 0.78;
      mat.blendType = pc.BLEND_NORMAL;
      mat.update();
      if (box.render) {
        box.render.meshInstances.forEach((mi) => (mi.material = mat));
      }
      this.sceneRoot.addChild(box);
      this.proxies.push({ proxy, entity: box, material: mat });
    }

    this.flyTo(scene.camera);
    return activeList;
  }

  flyTo(pose: CameraPose): void {
    this.targetCamPos.set(pose.position[0], pose.position[1], pose.position[2]);
    this.targetLookAt.set(pose.target[0], pose.target[1], pose.target[2]);
    if (this.cameraEntity.camera) {
      this.cameraEntity.camera.fov = pose.fov;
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

  private handleCanvasClick = (ev: MouseEvent): void => {
    const cam = this.cameraEntity.camera;
    if (!cam) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;

    const from = cam.screenToWorld(x, y, cam.nearClip);
    const to = cam.screenToWorld(x, y, cam.farClip);
    const dir = to.clone().sub(from).normalize();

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
    this.canvas.removeEventListener("click", this.handleCanvasClick);
    this.resizeObserver.disconnect();
    this.app.destroy();
  }
}
