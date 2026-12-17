import { describe, expect, it } from "vitest";
import type { SceneCameraView } from "@idt/shared-types";
import { lookAtFromOrbit, orbitFromLookAt, orbitFromSceneCamera } from "./camera-view";

/*
 * 期望值按 orbit-camera.js 的约定手算：
 *   yaw   = atan2(d.x, d.z)      （度）
 *   pitch = asin(-d.y / |d|)     （度，相机在上方为负）
 * 其中 d = position - target。
 */
describe("orbitFromLookAt", () => {
  it("converts the campus overview look-at (top-down, z+ back)", () => {
    const view = orbitFromLookAt([0, 28, 52], [0, 1, 0]);
    expect(view.yaw).toBeCloseTo(0, 10);
    // d = (0, 27, 52) → pitch = asin(-27 / sqrt(27² + 52²))
    expect(view.pitch).toBeCloseTo(-27.43972794819931, 6);
    expect(view.distance).toBeCloseTo(Math.hypot(0, 27, 52), 10);
    expect(view.pivot).toEqual([0, 1, 0]);
  });

  it("converts the chiller-unit near look-at", () => {
    const view = orbitFromLookAt([0, 12, 24], [0, 1.2, 0]);
    expect(view.yaw).toBeCloseTo(0, 10);
    // d = (0, 10.8, 24) → pitch = asin(-10.8 / sqrt(10.8² + 24²))
    expect(view.pitch).toBeCloseTo(-24.22774531795417, 6);
    expect(view.distance).toBeCloseTo(Math.hypot(0, 10.8, 24), 10);
    expect(view.pivot).toEqual([0, 1.2, 0]);
  });

  it("keeps yaw=0 when the camera sits on +z and yaw=90 when it sits on +x", () => {
    expect(orbitFromLookAt([0, 0, 10], [0, 0, 0]).yaw).toBeCloseTo(0, 10);
    expect(orbitFromLookAt([10, 0, 0], [0, 0, 0]).yaw).toBeCloseTo(90, 10);
    expect(orbitFromLookAt([0, 0, -10], [0, 0, 0]).yaw).toBeCloseTo(180, 10);
  });

  it("returns a finite zero-distance view when position equals target (no NaN)", () => {
    const view = orbitFromLookAt([1, 2, 3], [1, 2, 3]);
    expect(view.distance).toBe(0);
    expect(view.yaw).toBe(0);
    expect(view.pitch).toBe(0);
    expect(Number.isFinite(view.yaw)).toBe(true);
    expect(Number.isFinite(view.pitch)).toBe(true);
    expect(Number.isFinite(view.distance)).toBe(true);
    expect(view.pivot).toEqual([1, 2, 3]);
  });
});

describe("lookAtFromOrbit round-trip", () => {
  const cases: Array<[[number, number, number], [number, number, number]]> = [
    [[0, 28, 52], [0, 1, 0]],
    [[0, 12, 24], [0, 1.2, 0]],
    [[18, 9, -14], [2, 3, 1]],
    [[-5, -2, 6], [0, 0, 0]],
  ];

  it.each(cases)("restores position/target from %j -> %j", (position, target) => {
    const view = orbitFromLookAt(position, target);
    const back = lookAtFromOrbit(view);
    expect(back.position[0]).toBeCloseTo(position[0], 9);
    expect(back.position[1]).toBeCloseTo(position[1], 9);
    expect(back.position[2]).toBeCloseTo(position[2], 9);
    expect(back.target).toEqual(target);
  });
});

describe("orbitFromSceneCamera", () => {
  it("returns null for a missing camera view", () => {
    expect(orbitFromSceneCamera(undefined)).toBeNull();
    expect(orbitFromSceneCamera(null)).toBeNull();
  });

  it("returns null when the vectors are malformed or non-finite", () => {
    const bad = {
      position: [0, Number.NaN, 1],
      target: [0, 0, 0],
    } as unknown as SceneCameraView;
    expect(orbitFromSceneCamera(bad)).toBeNull();
  });

  it("converts a valid scene camera view and ignores fov for the orbit math", () => {
    const view: SceneCameraView = {
      position: [0, 28, 52],
      target: [0, 1, 0],
      fov: 45,
    };
    const orbit = orbitFromSceneCamera(view);
    expect(orbit).not.toBeNull();
    expect(orbit!.pitch).toBeCloseTo(-27.43972794819931, 6);
    expect(orbit!.distance).toBeCloseTo(Math.hypot(0, 27, 52), 10);
    expect(orbit!.pivot).toEqual([0, 1, 0]);
  });
});
