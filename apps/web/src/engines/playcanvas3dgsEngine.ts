import * as pc from "playcanvas";
import type { CameraPose, Scene3DItem, SpatialProxy } from "../core/schema";
import { convertSplatBufferToPlyBuffer, isGsplatPathOrName, stripUrlHash } from "../utils/gsplat-converter";

/**
 * LRU scene resource manager to prevent WebGL / 3DGS / GLB VRAM exhaustion across multi-scene switches.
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
 * PlayCanvas 3-Layer Hybrid Engine:
 * 1. Base Model Layer (loads real `.glb` Container via PlayCanvas AssetRegistry or spatial ground frame)
 * 2. Spatial Proxy Layer (ray-pickable volumes bound to semantic roles & IoT entityId)
 * 3. Dynamic Business Overlay + Orbit/Fly-to Camera Controller
 */
export class PlayCanvas3DGSEngine {
  private app: pc.Application;
  private cameraEntity: pc.Entity;
  private sceneRoot: pc.Entity;
  private proxies: ProxyVisualEntry[] = [];
  private lru: LruSceneCache;
  private targetCamPos = new pc.Vec3(0, 28, 48);
  private targetLookAt = new pc.Vec3(0, 1.5, 0);
  private currentLookAt = new pc.Vec3(0, 1.5, 0);
  private onPickProxy?: (proxy: SpatialProxy) => void;
  private resizeObserver: ResizeObserver;
  private dragging = false;
  private dragMoved = false;
  private lastMouse = { x: 0, y: 0 };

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

    this.cameraEntity = new pc.Entity("main-camera");
    this.cameraEntity.addComponent("camera", {
      clearColor: new pc.Color(0.03, 0.06, 0.12, 1),
      fov: 45,
      nearClip: 0.2,
      farClip: 600,
    });
    this.cameraEntity.setPosition(0, 28, 48);
    this.cameraEntity.lookAt(0, 1.5, 0);
    this.app.root.addChild(this.cameraEntity);

    const light = new pc.Entity("sun-light");
    light.addComponent("light", {
      type: "directional",
      color: new pc.Color(1, 0.98, 0.92),
      intensity: 1.45,
    });
    light.setEulerAngles(45, 35, 0);
    this.app.root.addChild(light);

    const fillLight = new pc.Entity("fill-light");
    fillLight.addComponent("light", {
      type: "directional",
      color: new pc.Color(0.55, 0.78, 1.0),
      intensity: 0.55,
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
    const { activeList } = this.lru.touch(scene.id);

    while (this.sceneRoot.children.length > 0) {
      const firstChild = this.sceneRoot.children[0];
      if (!firstChild) break;
      firstChild.destroy();
    }
    this.proxies = [];

    // Layer 1a: Ground grid base pad
    const ground = new pc.Entity("base-ground");
    ground.addComponent("render", { type: "box" });
    ground.setLocalScale(56, 0.25, 42);
    ground.setPosition(0, -0.15, 0);
    const groundMat = new pc.StandardMaterial();
    groundMat.diffuse = new pc.Color(0.07, 0.12, 0.20);
    groundMat.update();
    if (ground.render) {
      ground.render.meshInstances.forEach((mi) => (mi.material = groundMat));
    }
    this.sceneRoot.addChild(ground);

    // Layer 1b: Load real binary glTF (.glb) or 3DGS Gaussian Splatting (.splat/.ply) via PlayCanvas
    const modelUrl = scene.modelUrl || scene.splatUrl;
    if ((scene.modelType === "glb" || modelUrl.toLowerCase().endsWith(".glb")) && modelUrl) {
      this.app.assets.loadFromUrl(stripUrlHash(modelUrl), "container", (err, asset) => {
        if (err || !asset || !asset.resource) return;
        const container = asset.resource as pc.ContainerResource;
        const glbEntity = container.instantiateRenderEntity();
        glbEntity.setLocalScale(1.0, 1.0, 1.0);
        this.sceneRoot.addChild(glbEntity);
      });
    } else if (modelUrl && (scene.modelType === "splat" || isGsplatPathOrName(modelUrl))) {
      const cleanUrl = stripUrlHash(modelUrl);
      void (async () => {
        try {
          let loadUrl = cleanUrl;
          let revokeLater: string | null = null;
          if (cleanUrl.toLowerCase().endsWith(".splat")) {
            const resp = await fetch(cleanUrl);
            if (!resp.ok) return;
            const plyBuf = convertSplatBufferToPlyBuffer(await resp.arrayBuffer());
            loadUrl = URL.createObjectURL(new Blob([plyBuf], { type: "application/octet-stream" }));
            revokeLater = loadUrl;
          }
          const gsplatAsset = new pc.Asset(`gsplat_${Date.now()}`, "gsplat", { url: loadUrl, filename: "scene.ply" });
          this.app.assets.add(gsplatAsset);
          gsplatAsset.ready(() => {
            if (revokeLater) URL.revokeObjectURL(revokeLater);
            const splatEntity = new pc.Entity("gsplat-base");
            splatEntity.addComponent("gsplat", { asset: gsplatAsset });
            splatEntity.setLocalEulerAngles(180, 0, 0);
            this.sceneRoot.addChild(splatEntity);
          });
          this.app.assets.load(gsplatAsset);
        } catch {
          // Keep ground + spatial proxies visible on fallback
        }
      })();
    }

    // Layer 2: Spatial Proxy volumes bound to IoT entity_id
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
    const radius = Math.max(4, offset.length());
    let yaw = Math.atan2(offset.x, offset.z) - dx * 0.008;
    let pitch = Math.asin(Math.max(-0.95, Math.min(0.95, offset.y / radius))) + dy * 0.006;
    pitch = Math.max(0.08, Math.min(1.35, pitch));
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
    const nextLen = Math.max(5, Math.min(120, offset.length() * (1 + ev.deltaY * 0.001)));
    offset.normalize().mulScalar(nextLen);
    this.targetCamPos.copy(this.targetLookAt).add(offset);
  };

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
    this.canvas.removeEventListener("mousedown", this.handleMouseDown);
    window.removeEventListener("mousemove", this.handleMouseMove);
    window.removeEventListener("mouseup", this.handleMouseUp);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.canvas.removeEventListener("click", this.handleCanvasClick);
    this.resizeObserver.disconnect();
    this.app.destroy();
  }
}
