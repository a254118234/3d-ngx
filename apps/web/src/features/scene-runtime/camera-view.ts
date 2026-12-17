import type { SceneCameraView } from "@idt/shared-types";

/**
 * PlayCanvas `OrbitCamera` 脚本的视角状态（`restoreCameraView` 的入参）。
 *
 * <p><b>单位是「度」</b>：`OrbitCamera.reset(yaw, pitch, distance)` 和它的
 * `_calcYaw` / `_calcPitch` 全部按角度工作（见
 * `playcanvas/scripts/camera/orbit-camera.js`：`* pc.math.RAD_TO_DEG`）。
 * `EngineManager.captureCameraView()` 也是原样透出这些字段，所以整条链路上
 * yaw/pitch 都是度，不需要在别处再换算。
 */
export interface OrbitCameraView {
  /** 绕 Y 轴方位角（度） */
  yaw: number;
  /** 俯仰角（度）；相机在目标上方时为负，见下方推导 */
  pitch: number;
  /** 相机到 pivot 的距离 */
  distance: number;
  /** 轨道中心（即 look-at 的注视点） */
  pivot: [number, number, number];
}

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;
/** 视作「重合」的极小距离，避免 asin 除零得到 NaN */
const MIN_DISTANCE = 1e-6;

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function isVec3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

/**
 * 把「相机位置 + 注视点」转成 OrbitCamera 的 `{yaw, pitch, distance, pivot}`。
 *
 * <h3>符号约定怎么来的（不是猜的）</h3>
 *
 * <p>读 `orbit-camera.js` 的 `_updatePosition`：
 * <pre>
 *   position.copy(entity.forward);   // forward = -Z 轴
 *   position.mulScalar(-distance);
 *   position.add(pivotPoint);        // cameraPos = pivot - forward * distance
 * </pre>
 * 令 <code>d = position - target</code>，则 <code>forward = -d / |d|</code>。
 *
 * <p>`_calcYaw`：<code>yaw = atan2(-forward.x, -forward.z) * RAD_TO_DEG</code>，
 * 代入 <code>forward = -d/|d|</code> 得
 * <code>yaw = atan2(d.x, d.z)</code>（度）。
 *
 * <p>`_calcPitch` 去掉 yaw 后取
 * <code>pitch = atan2(forward.y, -forward.z)</code>。对单位向量这正是
 * <code>asin(forward.y)</code>，即 <code>pitch = asin(-d.y / |d|)</code>（度）。
 * 所以<b>相机在注视点上方（d.y &gt; 0）时 pitch 为负</b> —— 与脚本里
 * `_clampPitchAngle` 注释「Negative due as the pitch is inverted since the
 * camera is orbiting the entity」一致。
 */
export function orbitFromLookAt(
  position: [number, number, number],
  target: [number, number, number],
): OrbitCameraView {
  const pivot: [number, number, number] = [target[0], target[1], target[2]];
  const dx = position[0] - target[0];
  const dy = position[1] - target[1];
  const dz = position[2] - target[2];
  const distance = Math.hypot(dx, dy, dz);
  if (!(distance > MIN_DISTANCE)) {
    // 位置与注视点重合：没有方向可言。返回一个合法（非 NaN）的零距离视角，
    // 调用方仍可据此把 pivot 摆对，只是相机停在注视点上。
    return { yaw: 0, pitch: 0, distance: 0, pivot };
  }
  const yaw = Math.atan2(dx, dz) * RAD_TO_DEG;
  const pitch = Math.asin(clampUnit(-dy / distance)) * RAD_TO_DEG;
  return { yaw, pitch, distance, pivot };
}

/**
 * `orbitFromLookAt` 的反函数：由角度状态还原相机位置与注视点。
 *
 * <p>推导与上面互为逆运算：<code>position = pivot - forward * distance</code>，
 * 而 <code>forward = (-sin(yaw)cos(pitch), sin(pitch), -cos(yaw)cos(pitch))</code>
 * （PlayCanvas 相机 -Z 朝前）。主要用于单测验证符号约定自洽。
 */
export function lookAtFromOrbit(view: OrbitCameraView): {
  position: [number, number, number];
  target: [number, number, number];
} {
  const yaw = view.yaw * DEG_TO_RAD;
  const pitch = view.pitch * DEG_TO_RAD;
  const cp = Math.cos(pitch);
  const forward: [number, number, number] = [
    -Math.sin(yaw) * cp,
    Math.sin(pitch),
    -Math.cos(yaw) * cp,
  ];
  const [px, py, pz] = view.pivot;
  return {
    position: [
      px - forward[0] * view.distance,
      py - forward[1] * view.distance,
      pz - forward[2] * view.distance,
    ],
    target: [px, py, pz],
  };
}

/**
 * 场景文档里的 `settings.cameraView` → OrbitCamera 视角。
 * 缺失或数值非法时返回 `null`，让调用方回落到自动取景。
 */
export function orbitFromSceneCamera(view?: SceneCameraView | null): OrbitCameraView | null {
  if (!view || !isVec3(view.position) || !isVec3(view.target)) return null;
  return orbitFromLookAt(view.position, view.target);
}
