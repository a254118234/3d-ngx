/*
 * 城市破雾激光过场 —— 2026-12-04 从 3d-api 移植。
 *
 * <h2>为什么是独立一套渲染器</h2>
 * 3d-ngx 原有的 env/factory/hvac 三套走 `SmartAssemblyCanvas`（WebGL 画装配场景），
 * 而 city 系列是**两层叠加**：
 *   底层 WebGL  —— 程序化城市（地面 / 楼体 / 四层体积雾）+ 激光扫过破雾
 *   上层 Canvas2D —— 激光曲线带状描边、火花/雾气粒子、里程碑标注
 * 两者最终合成到同一张 2D 画布（`drawImage` 贴底 + 2D 叠加）。
 * 硬塞进装配渲染器会让那 1500 行变得不可读，所以单独成文件。
 *
 * <h2>与原实现的差异</h2>
 * 原代码依赖全局单例 `_sharedAssemblyGl`（跨动画复用 context）。
 * 这里改成实例化：每个 `<CityFogCanvas>` 持有自己的 renderer，
 * 用 `useRef` 保证一次创建、组件卸载时释放。语义等价，但不污染全局。
 *
 * <h2>⛔ 不要"优化"这两处数学</h2>
 *   · 激光前沿的 `evalCityLaser` 在 JS 与 GLSL 中各有一份，**必须逐字一致** ——
 *     GLSL 那份决定楼体/地面/雾的显隐（破雾边缘），JS 那份决定标注何时浮出。
 *     两边公式漂移一点点，就会出现"雾散了但标注不出现"。
 *   · 三个 mode 的系数是调出来的视觉，不是随手写的噪声。
 */

export interface CityPalette {
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
  glow: string;
}

export interface CitySpark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  isMist: boolean;
  life: number;
  maxLife: number;
}

type Mat4 = Float32Array;
type Vec3 = [number, number, number];
type Landmark = [number, number, number, string];

/* ────────────────────────────── 矩阵 ────────────────────────────── */

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, (2 * far * near) * nf, 0,
  ]);
}

function mat4LookAt(eye: number[], target: number[], up: number[]): Mat4 {
  let zx = eye[0]! - target[0]!;
  let zy = eye[1]! - target[1]!;
  let zz = eye[2]! - target[2]!;
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1]! * zz - up[2]! * zy;
  let xy = up[2]! * zx - up[0]! * zz;
  let xz = up[0]! * zy - up[1]! * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0]! + xy * eye[1]! + xz * eye[2]!),
    -(yx * eye[0]! + yy * eye[1]! + yz * eye[2]!),
    -(zx * eye[0]! + zy * eye[1]! + zz * eye[2]!), 1,
  ]);
}

function mat4Mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      out[j * 4 + i] =
        a[0 * 4 + i]! * b[j * 4 + 0]! +
        a[1 * 4 + i]! * b[j * 4 + 1]! +
        a[2 * 4 + i]! * b[j * 4 + 2]! +
        a[3 * 4 + i]! * b[j * 4 + 3]!;
    }
  }
  return out;
}

function projectPoint(mvp: Mat4, x: number, y: number, z: number, w: number, h: number) {
  const cx = mvp[0]! * x + mvp[4]! * y + mvp[8]! * z + mvp[12]!;
  const cy = mvp[1]! * x + mvp[5]! * y + mvp[9]! * z + mvp[13]!;
  const cz = mvp[2]! * x + mvp[6]! * y + mvp[10]! * z + mvp[14]!;
  const cw = mvp[3]! * x + mvp[7]! * y + mvp[11]! * z + mvp[15]!;
  if (cw <= 0.1) return null;
  return {
    sx: ((cx / cw) * 0.5 + 0.5) * w,
    sy: (1.0 - ((cy / cw) * 0.5 + 0.5)) * h,
    depth: cz / cw,
    w: cw,
  };
}

function hexRgb3(hex: string): Vec3 {
  const n = parseInt(String(hex || "#38bdf8").replace("#", "").padEnd(6, "0").slice(0, 6), 16) || 0x38bdf8;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* ────────────────────── 激光前沿（JS 版，须与 GLSL 同源）────────────────────── */

/** 0=裂空 1=双弧 2=涡流。与 spec.domain 对应。 */
export function cityModeIndex(domain: string | undefined): number {
  return domain === "city-arc" ? 1 : domain === "city-vortex" ? 2 : 0;
}

/** 激光前沿的有符号距离。用于判断某点"是否已被破雾覆盖"。 */
function evalCitySignedDist(x: number, z: number, p: number, t: number, modeIdx: number): number {
  if (modeIdx === 0) {
    const u = x * 0.76 + z * 0.65;
    const v = -x * 0.65 + z * 0.76;
    const wig =
      2.85 * Math.sin(v * 0.23 + t * 1.35) +
      1.42 * Math.sin(v * 0.53 - t * 2.15 + 1.2) +
      0.68 * Math.sin(v * 1.19 + t * 3.5 - 0.7) +
      0.32 * Math.sin(v * 2.55 - t * 5.4);
    return u - (-17.2 + p * 35.5 + wig);
  }
  if (modeIdx === 1) {
    const u = x * 0.32 + z * 0.947;
    const v = x * 0.947 - z * 0.32;
    const wA =
      2.45 * Math.sin(v * 0.27 - t * 1.85) +
      1.48 * Math.cos(v * 0.61 + t * 2.65) +
      0.78 * Math.sin(v * 1.43 - t * 4.6) +
      0.35 * Math.cos(v * 3.1 - t * 7.2);
    return u - (-16.8 + p * 35.0 + wA);
  }
  const r = Math.hypot(x, z);
  const ang = Math.atan2(z, x);
  const wig =
    2.18 * Math.sin(ang * 3.0 + t * 1.55 + r * 0.16) +
    1.28 * Math.cos(ang * 5.0 - t * 2.35) +
    0.74 * Math.sin(ang * 8.0 + t * 3.7 - r * 0.24) +
    0.35 * Math.cos(ang * 13.0 - t * 5.9);
  return r - (-1.0 + p * 23.8 + wig);
}

/** 采样激光曲线的 3D 折线，供 2D 层描边发光。 */
function sampleCityLaserCurves(p: number, t: number, modeIdx: number): Vec3[][] {
  const curves: Vec3[][] = [];
  if (modeIdx === 0) {
    const pts: Vec3[] = [];
    const front = -17.2 + p * 35.5;
    for (let i = 0; i <= 72; i++) {
      const v = -18.0 + (i / 72) * 36.0;
      const wig =
        2.85 * Math.sin(v * 0.23 + t * 1.35) +
        1.42 * Math.sin(v * 0.53 - t * 2.15 + 1.2) +
        0.68 * Math.sin(v * 1.19 + t * 3.5 - 0.7) +
        0.32 * Math.sin(v * 2.55 - t * 5.4);
      const u = front + wig;
      pts.push([
        u * 0.76 - v * 0.65,
        0.55 + 0.35 * Math.sin(v * 0.6 + t * 3.2),
        u * 0.65 + v * 0.76,
      ]);
    }
    curves.push(pts);
  } else if (modeIdx === 1) {
    const ptsA: Vec3[] = [];
    const ptsB: Vec3[] = [];
    const front = -16.8 + p * 35.0;
    for (let i = 0; i <= 72; i++) {
      const v = -18.0 + (i / 72) * 36.0;
      const wA =
        2.45 * Math.sin(v * 0.27 - t * 1.85) +
        1.48 * Math.cos(v * 0.61 + t * 2.65) +
        0.78 * Math.sin(v * 1.43 - t * 4.6) +
        0.35 * Math.cos(v * 3.1 - t * 7.2);
      const wB = wA + 1.72 * Math.sin(v * 0.43 + t * 2.9 + 2.1) + 0.62 * Math.cos(v * 1.85 - t * 5.4);
      const uA = front + wA;
      const uB = front - 1.45 + wB;
      ptsA.push([uA * 0.32 + v * 0.947, 0.65 + 0.38 * Math.sin(v * 0.8 - t * 4.0), uA * 0.947 - v * 0.32]);
      ptsB.push([uB * 0.32 + v * 0.947, 0.5 + 0.32 * Math.cos(v * 0.7 + t * 3.6), uB * 0.947 - v * 0.32]);
    }
    curves.push(ptsA, ptsB);
  } else {
    const pts: Vec3[] = [];
    const frontR = Math.max(0.4, -1.0 + p * 23.8);
    for (let i = 0; i <= 84; i++) {
      const ang = (i / 84) * Math.PI * 2;
      const wig =
        2.18 * Math.sin(ang * 3.0 + t * 1.55 + frontR * 0.16) +
        1.28 * Math.cos(ang * 5.0 - t * 2.35) +
        0.74 * Math.sin(ang * 8.0 + t * 3.7 - frontR * 0.24) +
        0.35 * Math.cos(ang * 13.0 - t * 5.9);
      const r = Math.max(0.25, frontR + wig);
      pts.push([Math.cos(ang) * r, 0.58 + 0.28 * Math.sin(ang * 6.0 + t * 3.0), Math.sin(ang) * r]);
    }
    curves.push(pts);
  }
  return curves;
}

/* ────────────────────────────── GLSL ────────────────────────────── */

/*
 * 激光前沿的 GLSL 版 —— 与上面的 evalCitySignedDist **逐字对应**。
 * 改任何一个系数，两边必须同时改（见文件头注释）。
 */
const CITY_LASER_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 31.7); a *= 0.5; }
  return s;
}
vec2 evalCityLaser(vec2 xz, float p, float t, float mode) {
  if (mode < 0.5) {
    float u = xz.x * 0.76 + xz.y * 0.65;
    float v = -xz.x * 0.65 + xz.y * 0.76;
    float front = -17.2 + p * 35.5;
    float wig = 2.85 * sin(v * 0.23 + t * 1.35) + 1.42 * sin(v * 0.53 - t * 2.15 + 1.2) + 0.68 * sin(v * 1.19 + t * 3.5 - 0.7) + 0.32 * sin(v * 2.55 - t * 5.4);
    float d = u - (front + wig);
    return vec2(d, abs(d));
  } else if (mode < 1.5) {
    float u = xz.x * 0.32 + xz.y * 0.947;
    float v = xz.x * 0.947 - xz.y * 0.32;
    float front = -16.8 + p * 35.0;
    float wA = 2.45 * sin(v * 0.27 - t * 1.85) + 1.48 * cos(v * 0.61 + t * 2.65) + 0.78 * sin(v * 1.43 - t * 4.6) + 0.35 * cos(v * 3.1 - t * 7.2);
    float wB = wA + 1.72 * sin(v * 0.43 + t * 2.9 + 2.1) + 0.62 * cos(v * 1.85 - t * 5.4);
    float dA = u - (front + wA);
    float dB = u - (front - 1.45 + wB);
    return vec2(min(dA, dB), min(abs(dA), abs(dB)));
  } else {
    float r = length(xz);
    float ang = atan(xz.y, xz.x);
    float frontR = -1.0 + p * 23.8;
    float wig = 2.18 * sin(ang * 3.0 + t * 1.55 + r * 0.16) + 1.28 * cos(ang * 5.0 - t * 2.35) + 0.74 * sin(ang * 8.0 + t * 3.7 - r * 0.24) + 0.35 * cos(ang * 13.0 - t * 5.9);
    float d = r - (frontR + wig);
    return vec2(d, abs(d));
  }
}
`;

const VS_SIMPLE = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNorm;
uniform mat4 uVp;
out vec3 vW;
void main(){ vW = aPos; gl_Position = uVp * vec4(aPos, 1.0); }`;

const FS_CITY_FLOOR = `#version 300 es
precision highp float;
in vec3 vW;
uniform float uTime, uProg, uMode;
uniform vec3 uBg, uPri, uSec, uAcc, uGlow;
out vec4 o;
${CITY_LASER_GLSL}
void main(){
  vec2 xz = vW.xz;
  float dist = length(xz);
  vec2 lf = evalCityLaser(xz, uProg, uTime, uMode);
  float reveal = 1.0 - smoothstep(-0.55, 0.75, lf.x);
  float laserCore = exp(-lf.y * 8.5);
  float laserHalo = exp(-lf.y * 1.65);
  float shockRipple = sin(lf.x * 7.5 - uTime * 14.0) * 0.5 + 0.5;
  float afterWave = exp(-abs(lf.x + 1.8) * 1.2) * shockRipple;
  vec2 blk = abs(fract(xz / 2.6 - 0.5) - 0.5) * 2.6;
  float road = 1.0 - smoothstep(0.16, 0.26, min(blk.x, blk.y));
  float mainAve = 1.0 - smoothstep(0.65, 0.95, min(abs(xz.x), abs(xz.y)));
  float ringRoad = uMode > 1.5 ? (1.0 - smoothstep(0.18, 0.34, min(abs(dist - 4.8), abs(dist - 9.6)))) : 0.0;
  float flowX = pow(0.5 + 0.5 * sin(xz.x * 2.4 - uTime * 7.0), 8.0);
  float flowZ = pow(0.5 + 0.5 * sin(xz.y * 2.4 + uTime * 6.5), 8.0);
  vec3 clearCol = uBg * 1.25 + uPri * (road * 0.26 + mainAve * 0.34 + ringRoad * 0.42)
                + uAcc * ((road * flowX + mainAve * flowZ + ringRoad * flowX) * 0.85);
  float fogNoise = fbm2(xz * 0.22 + vec2(uTime * 0.16, -uTime * 0.12));
  vec3 fogCol = mix(uBg * 0.72, uBg * 1.45 + uSec * 0.08, fogNoise);
  vec3 col = mix(fogCol, clearCol, reveal);
  col += uGlow * (laserHalo * 0.95 + afterWave * 0.38 * reveal) + vec3(1.0, 0.99, 0.96) * (laserCore * 1.35);
  float edgeFade = exp(-dist * dist * 0.0018);
  o = vec4(mix(uBg * 0.75, col, edgeFade), 1.0);
}`;

const VS_CITY_BLDG = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNorm;
in vec2 aMeta;
uniform mat4 uVp;
out vec3 vW; out vec3 vN; out vec2 vMeta;
void main(){ vW = aPos; vN = aNorm; vMeta = aMeta; gl_Position = uVp * vec4(aPos, 1.0); }`;

const FS_CITY_BLDG = `#version 300 es
precision highp float;
in vec3 vW; in vec3 vN; in vec2 vMeta;
uniform vec3 uEye, uBg, uPri, uSec, uAcc, uGlow;
uniform float uTime, uProg, uMode;
out vec4 o;
${CITY_LASER_GLSL}
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vW);
  vec2 lf = evalCityLaser(vW.xz, uProg, uTime, uMode);
  float reveal = 1.0 - smoothstep(-0.35, 0.65, lf.x);
  float bootBoost = exp(-max(0.0, -lf.x) * 0.55) * reveal;
  vec3 L = normalize(vec3(0.48, 0.86, 0.38));
  float diff = max(dot(N, L), 0.0);
  float fr = pow(1.0 - max(dot(N, V), 0.0), 2.4);
  vec3 baseWall = mix(vec3(0.07, 0.12, 0.22), vec3(0.18, 0.27, 0.42), fract(vMeta.y * 7.13));
  vec3 clearLit = baseWall * (0.45 + diff * 0.78) + uPri * fr * 0.52;
  if (abs(N.y) < 0.45 && vW.y > 0.14) {
    float uCoord = abs(N.x) > 0.5 ? vW.z : vW.x;
    vec2 winCell = vec2(uCoord * 4.6, vW.y * 4.2);
    vec2 wf = fract(winCell);
    vec2 wi = floor(winCell);
    float frame = step(0.18, wf.x) * step(wf.x, 0.82) * step(0.22, wf.y) * step(wf.y, 0.78);
    float rHash = hash21(wi + vMeta.y * 19.7);
    float litProb = step(0.36, rHash);
    float cascade = smoothstep(0.0, 1.0, (-lf.x * 1.35) - vW.y * 0.28 + 1.1);
    vec3 winTone = rHash > 0.83 ? uAcc : (rHash > 0.58 ? uGlow : uPri);
    float flicker = 0.82 + 0.18 * sin(uTime * 3.2 + rHash * 40.0);
    clearLit += winTone * frame * litProb * cascade * flicker * (0.85 + bootBoost * 0.9);
  }
  float roofTrim = smoothstep(vMeta.x - 0.14, vMeta.x - 0.02, vW.y);
  clearLit += mix(uPri, uGlow, 0.5) * roofTrim * (0.48 + bootBoost * 0.75);
  float mistH = exp(-vW.y * 0.42);
  float mistN = fbm2(vW.xz * 0.28 + vec2(uTime * 0.18, -uTime * 0.14));
  vec3 shrouded = mix(uBg * 0.85, uBg * 1.65 + uSec * 0.10, mistN * mistH) + uSec * fr * 0.12 * (1.0 - mistH * 0.5);
  vec3 col = mix(shrouded, clearLit, reveal);
  float beamCore = exp(-lf.y * 9.0);
  float beamBand = exp(-lf.y * 2.1);
  float scanUp = 0.55 + 0.45 * sin(vW.y * 16.0 - uTime * 24.0 + vW.x * 2.0);
  col += uGlow * beamBand * (0.95 + 0.45 * scanUp) + vec3(1.0, 0.99, 0.97) * beamCore * 1.45;
  float distFade = exp(-dot(vW.xz, vW.xz) * 0.0016);
  o = vec4(mix(uBg * 0.78, col, distFade), 1.0);
}`;

const VS_CITY_FOG = `#version 300 es
precision highp float;
in vec3 aPos;
in vec3 aNorm;
uniform mat4 uVp;
uniform float uLayerY;
out vec3 vW;
void main(){ vW = vec3(aPos.x, uLayerY, aPos.z); gl_Position = uVp * vec4(vW, 1.0); }`;

const FS_CITY_FOG = `#version 300 es
precision highp float;
in vec3 vW;
uniform float uTime, uProg, uMode, uLayerY, uDensity;
uniform vec3 uBg, uPri, uSec, uGlow;
out vec4 o;
${CITY_LASER_GLSL}
void main(){
  vec2 xz = vW.xz;
  float r2 = dot(xz, xz);
  if (r2 > 960.0) discard;
  vec2 lf = evalCityLaser(xz, uProg, uTime, uMode);
  vec2 drift = vec2(uTime * (0.28 + uLayerY * 0.05), -uTime * 0.19 + uLayerY * 1.7);
  float n1 = fbm2(xz * 0.24 + drift);
  float n2 = fbm2(xz * 0.58 - drift * 1.35 + n1 * 1.25);
  float cloud = smoothstep(0.26, 0.82, n1 * 0.62 + n2 * 0.38);
  float perturb = (n2 - 0.5) * 1.65;
  float fogMask = smoothstep(-0.35, 1.85, lf.x + perturb);
  float burnEdge = exp(-lf.y * 1.75) * (0.45 + 0.85 * n2);
  float radial = exp(-r2 * 0.0022);
  float alpha = clamp((cloud * fogMask * uDensity + burnEdge * 0.36) * radial, 0.0, 0.78);
  if (alpha < 0.008) discard;
  vec3 darkMist = mix(uBg * 0.92, uBg * 1.85 + uSec * 0.18 + uPri * 0.08, n1);
  vec3 litMist = mix(uGlow, vec3(1.0, 0.99, 0.97), exp(-lf.y * 5.0));
  vec3 col = mix(darkMist, litMist, clamp(burnEdge * 1.25, 0.0, 1.0));
  o = vec4(col, alpha);
}`;

/* ────────────────────────────── 渲染器 ────────────────────────────── */

interface Program {
  prog: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
}

interface Prim {
  vao: WebGLVertexArrayObject;
  count: number;
}

const CUBE_FACES: Array<[Vec3, Vec3[]]> = [
  [[0, 1, 0], [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]]],
  [[0, -1, 0], [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]]],
  [[0, 0, 1], [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]]],
  [[0, 0, -1], [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]]],
  [[1, 0, 0], [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]]],
  [[-1, 0, 0], [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]]],
];

export class CityFogRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private floorProg: Program | null = null;
  private bldgProg: Program | null = null;
  private fogProg: Program | null = null;
  private floorPrim: Prim | null = null;
  private fogPrim: Prim | null = null;
  private cities: Array<{ prim: Prim | null; landmarks: Landmark[] }> = [];

  /**
   * 惰性初始化。WebGL2 不可用时返回 false，调用方降级为纯色背景
   * （原实现就是这个行为，不能因为拿不到 context 就白屏）。
   */
  private ensure(): boolean {
    if (this.gl) return true;
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2", { antialias: true, alpha: false });
      if (!gl) return false;
      this.canvas = c;
      this.gl = gl;

      this.floorProg = this.buildProgram(VS_SIMPLE, FS_CITY_FLOOR, ["uVp", "uTime", "uProg", "uMode", "uBg", "uPri", "uSec", "uAcc", "uGlow"]);
      this.bldgProg = this.buildProgram(VS_CITY_BLDG, FS_CITY_BLDG, ["uVp", "uEye", "uTime", "uProg", "uMode", "uBg", "uPri", "uSec", "uAcc", "uGlow"]);
      this.fogProg = this.buildProgram(VS_CITY_FOG, FS_CITY_FOG, ["uVp", "uTime", "uProg", "uMode", "uLayerY", "uDensity", "uBg", "uPri", "uSec", "uGlow"]);

      const R = 36;
      const quad = new Float32Array([
        -R, 0, -R, 0, 1, 0, -R, 0, R, 0, 1, 0, R, 0, R, 0, 1, 0,
        -R, 0, -R, 0, 1, 0, R, 0, R, 0, 1, 0, R, 0, -R, 0, 1, 0,
      ]);
      this.floorPrim = this.floorProg ? this.mkQuadVao(this.floorProg.prog, quad) : null;
      this.fogPrim = this.fogProg ? this.mkQuadVao(this.fogProg.prog, quad) : null;

      this.cities = this.bldgProg
        ? [this.buildProceduralCity(0), this.buildProceduralCity(1), this.buildProceduralCity(2)]
        : [];
      return true;
    } catch {
      this.gl = null;
      return false;
    }
  }

  private buildProgram(vs: string, fs: string, uniforms: string[]): Program | null {
    const gl = this.gl;
    if (!gl) return null;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        // 移植期间最容易出问题的地方：拿不到编译错误就只能猜。
        // eslint-disable-next-line no-console
        console.error("[city-fog] shader 编译失败:", gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const v = compile(gl.VERTEX_SHADER, vs);
    const f = compile(gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      // eslint-disable-next-line no-console
      console.error("[city-fog] program 链接失败:", gl.getProgramInfoLog(prog));
      return null;
    }
    const map: Record<string, WebGLUniformLocation | null> = {};
    for (const name of uniforms) map[name] = gl.getUniformLocation(prog, name);
    return { prog, uniforms: map };
  }

  /**
   * 楼体顶点：`pos3 + norm3 + meta2` = 8 floats / 32 bytes。
   *
   * <p>⛔ 不能与 `mkQuadVao` 合并。地面/雾的 quad 只有 `pos3 + norm3`（6 floats），
   * 用 32 字节步长去读会让每个顶点错位 8 字节，拾取到上一顶点的法线，
   * 且 `count = len/8` 会少算 1/4 顶点（地面只剩半个 quad）。
   * 这是 2026-12-04 移植时差点埋进去的坑，原文是两份独立的 mkVao。
   */
  private mkVao(prog: WebGLProgram, arr: Float32Array): Prim | null {
    const gl = this.gl;
    if (!gl) return null;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const pL = gl.getAttribLocation(prog, "aPos");
    const nL = gl.getAttribLocation(prog, "aNorm");
    const mL = gl.getAttribLocation(prog, "aMeta");
    const stride = 32;
    if (pL >= 0) { gl.enableVertexAttribArray(pL); gl.vertexAttribPointer(pL, 3, gl.FLOAT, false, stride, 0); }
    if (nL >= 0) { gl.enableVertexAttribArray(nL); gl.vertexAttribPointer(nL, 3, gl.FLOAT, false, stride, 12); }
    if (mL >= 0) { gl.enableVertexAttribArray(mL); gl.vertexAttribPointer(mL, 2, gl.FLOAT, false, stride, 24); }
    gl.bindVertexArray(null);
    return { vao, count: arr.length / 8 };
  }

  /** 地面 / 雾层的大 quad：`pos3 + norm3` = 6 floats / 24 bytes。 */
  private mkQuadVao(prog: WebGLProgram, arr: Float32Array): Prim | null {
    const gl = this.gl;
    if (!gl) return null;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const pL = gl.getAttribLocation(prog, "aPos");
    const nL = gl.getAttribLocation(prog, "aNorm");
    if (pL >= 0) { gl.enableVertexAttribArray(pL); gl.vertexAttribPointer(pL, 3, gl.FLOAT, false, 24, 0); }
    if (nL >= 0) { gl.enableVertexAttribArray(nL); gl.vertexAttribPointer(nL, 3, gl.FLOAT, false, 24, 12); }
    gl.bindVertexArray(null);
    return { vao, count: arr.length / 6 };
  }

  private pushCityBox(
    out: number[], cx: number, cy: number, cz: number,
    sx: number, sy: number, sz: number, topY: number, seed: number, rotY = 0,
  ) {
    const cY = Math.cos(rotY);
    const sY = Math.sin(rotY);
    for (const [n, fv] of CUBE_FACES) {
      const rnx = n[0] * cY + n[2] * sY;
      const rnz = -n[0] * sY + n[2] * cY;
      for (const p0 of [fv[0]!, fv[1]!, fv[2]!, fv[0]!, fv[2]!, fv[3]!]) {
        const lx = p0[0] * sx;
        const ly = p0[1] * sy;
        const lz = p0[2] * sz;
        out.push(cx + lx * cY + lz * sY, cy + ly, cz - lx * sY + lz * cY, rnx, n[1], rnz, topY, seed);
      }
    }
  }

  private buildProceduralCity(styleIdx: number): { prim: Prim | null; landmarks: Landmark[] } {
    let s = 1337 + styleIdx * 7919;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const v: number[] = [];
    const landmarks: Landmark[] = [];

    if (styleIdx === 0) {
      for (const [lx, lz, hMain] of [[-1.35, -1.15, 5.8], [1.45, 1.15, 5.2]] as const) {
        this.pushCityBox(v, lx, 0.45, lz, 1.55, 0.9, 1.55, hMain + 1.1, rnd());
        this.pushCityBox(v, lx, hMain * 0.5 + 0.3, lz, 1.08, hMain, 1.08, hMain + 1.1, rnd());
        this.pushCityBox(v, lx, hMain + 0.55, lz, 0.62, 0.72, 0.62, hMain + 1.1, rnd());
        this.pushCityBox(v, lx, hMain + 1.25, lz, 0.09, 0.85, 0.09, hMain + 1.6, rnd());
        landmarks.push([lx, hMain + 1.4, lz, "CORE-TWIN"]);
      }
    } else if (styleIdx === 1) {
      const hubs: Array<[number, number, number]> = [
        [-2.4, -1.6, 5.4], [2.3, -1.4, 5.9], [0.1, 2.2, 5.1], [-2.8, 2.5, 4.4], [2.9, 2.4, 4.6],
      ];
      hubs.forEach(([lx, lz, hM], idx) => {
        const sd = rnd();
        this.pushCityBox(v, lx, hM * 0.5, lz, 1.32, hM, 1.24, hM + 0.9, sd, 0.12 * (idx % 2 ? 1 : -1));
        this.pushCityBox(v, lx + 0.15, hM + 0.38, lz, 0.68, 0.76, 0.68, hM + 0.9, sd);
        this.pushCityBox(v, lx + 0.15, hM + 1.05, lz, 0.08, 0.75, 0.08, hM + 1.4, sd);
        if (idx < 3) landmarks.push([lx, hM + 1.1, lz, `NEON-0${idx + 1}`]);
      });
      this.pushCityBox(v, -0.05, 2.85, -1.5, 4.8, 0.22, 0.42, 3.1, 0.77);
      this.pushCityBox(v, 1.2, 2.35, 0.4, 0.38, 0.2, 3.9, 2.6, 0.41, 0.56);
      this.pushCityBox(v, -1.35, 3.35, 0.3, 0.36, 0.18, 3.9, 3.6, 0.63, -0.58);
    } else {
      for (let tier = 0; tier < 5; tier++) {
        const th = 1.28;
        const cy = 0.64 + tier * 1.18;
        const wT = 1.65 - tier * 0.24;
        this.pushCityBox(v, 0, cy, 0, wT, th, wT, 6.8, 0.5 + tier * 0.1, tier * 0.32);
      }
      this.pushCityBox(v, 0, 6.55, 0, 0.12, 1.15, 0.12, 7.1, 0.95);
      landmarks.push([0, 7.0, 0, "ECO-SPIRE"]);
    }

    for (let gx = -6; gx <= 6; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        const bx = gx * 2.6 + (rnd() - 0.5) * 0.55;
        const bz = gz * 2.6 + (rnd() - 0.5) * 0.55;
        const rCenter = Math.hypot(bx, bz);
        if (styleIdx === 0 && (Math.abs(bx) < 0.95 || Math.abs(bz) < 0.95) && rCenter > 2.4) continue;
        if (styleIdx === 0 && rCenter < 2.35) continue;
        if (styleIdx === 1 && rCenter < 3.6) continue;
        if (styleIdx === 2 && (rCenter < 2.4 || Math.abs(rCenter - 4.8) < 0.65 || Math.abs(rCenter - 9.6) < 0.65)) continue;

        const distFactor = Math.max(0.22, 1.0 - rCenter / 19.5);
        const h = (0.75 + Math.pow(rnd(), 1.45) * 3.95) * (0.45 + 0.78 * distFactor);
        const bw = 0.72 + rnd() * 0.78;
        const bd = 0.72 + rnd() * 0.78;
        const seed = rnd();
        const rot = styleIdx === 2 ? Math.atan2(bz, bx) : 0;
        this.pushCityBox(v, bx, h * 0.5, bz, bw, h, bd, h, seed, rot);
        if (h > 2.15) {
          const h2 = 0.42 + rnd() * 0.75;
          this.pushCityBox(v, bx, h + h2 * 0.5, bz, bw * 0.62, h2, bd * 0.62, h + h2, seed, rot);
          if (rnd() > 0.52) this.pushCityBox(v, bx, h + h2 + 0.35, bz, 0.06, 0.7, 0.06, h + h2 + 0.7, seed, 0);
          if (landmarks.length < 4 && rCenter > 3.5 && rCenter < 10.5 && h > 3.1) {
            landmarks.push([bx, h + h2 + 0.5, bz, `SECTOR-0${landmarks.length + 1}`]);
          }
        }
      }
    }

    const prim = this.bldgProg ? this.mkVao(this.bldgProg.prog, new Float32Array(v)) : null;
    return { prim, landmarks };
  }

  /**
   * 画一帧。`ctx2d` 是最终可见的画布；WebGL 结果先渲染到离屏 canvas 再贴过来。
   *
   * @param p        0..1 进度
   * @param elapsed  秒（循环模式下持续增长）
   * @param sparks   粒子池（跨帧复用，调用方持有）
   */
  render(
    ctx2d: CanvasRenderingContext2D,
    w: number,
    h: number,
    spec: { domain?: string; palette: CityPalette },
    p: number,
    elapsed: number,
    sparks: CitySpark[],
    loopMode = false,
  ) {
    const modeIdx = cityModeIndex(spec.domain);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.max(2, Math.floor(w * dpr));
    const ph = Math.max(2, Math.floor(h * dpr));

    const punchT = !loopMode && p > 0.8 ? Math.pow((p - 0.8) / 0.2, 2.2) : 0;
    const baseYaw = modeIdx === 0 ? -0.68 : modeIdx === 1 ? 0.42 : -0.35;
    const yaw = loopMode ? baseYaw + elapsed * 0.28 : baseYaw + p * 1.18;
    const pitch = loopMode ? 0.52 : 0.66 - p * 0.22 - punchT * 0.12;
    const dist = loopMode ? 15.6 : 19.2 - p * 5.2 - punchT * 6.2;
    const ty = loopMode ? 1.45 : 1.55 + punchT * 1.15;
    const fov = ((loopMode ? 48 : 47 + 18 * punchT) * Math.PI) / 180;
    const eye: Vec3 = [
      Math.cos(pitch) * Math.sin(yaw) * dist,
      Math.max(1.2, ty + Math.sin(pitch) * dist),
      Math.cos(pitch) * Math.cos(yaw) * dist,
    ];
    const vp = mat4Mul(
      mat4Perspective(fov, w / h, 0.25, 160),
      mat4LookAt(eye as number[], [0, ty, 0], [0, 1, 0]),
    );

    const ok = this.ensure();
    const gl = this.gl;
    const canvas = this.canvas;
    let landmarks: Landmark[] = [];

    if (ok && gl && canvas && this.floorProg && this.bldgProg && this.fogProg && this.floorPrim && this.fogPrim && this.cities[modeIdx]) {
      const city = this.cities[modeIdx]!;
      landmarks = city.landmarks;
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const bg = hexRgb3(spec.palette.bg);
      const pri = hexRgb3(spec.palette.primary);
      const sec = hexRgb3(spec.palette.secondary);
      const acc = hexRgb3(spec.palette.accent);
      const glow = hexRgb3(spec.palette.glow);

      gl.viewport(0, 0, pw, ph);
      gl.depthMask(true);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      // 地面
      const fp = this.floorProg;
      gl.useProgram(fp.prog);
      gl.uniformMatrix4fv(fp.uniforms.uVp!, false, vp);
      gl.uniform1f(fp.uniforms.uTime!, elapsed);
      gl.uniform1f(fp.uniforms.uProg!, p);
      gl.uniform1f(fp.uniforms.uMode!, modeIdx);
      gl.uniform3fv(fp.uniforms.uBg!, bg);
      gl.uniform3fv(fp.uniforms.uPri!, pri);
      gl.uniform3fv(fp.uniforms.uSec!, sec);
      gl.uniform3fv(fp.uniforms.uAcc!, acc);
      gl.uniform3fv(fp.uniforms.uGlow!, glow);
      gl.bindVertexArray(this.floorPrim.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.floorPrim.count);

      // 楼体
      const bp = this.bldgProg;
      if (city.prim) {
        gl.useProgram(bp.prog);
        gl.uniformMatrix4fv(bp.uniforms.uVp!, false, vp);
        gl.uniform3fv(bp.uniforms.uEye!, eye);
        gl.uniform1f(bp.uniforms.uTime!, elapsed);
        gl.uniform1f(bp.uniforms.uProg!, p);
        gl.uniform1f(bp.uniforms.uMode!, modeIdx);
        gl.uniform3fv(bp.uniforms.uBg!, bg);
        gl.uniform3fv(bp.uniforms.uPri!, pri);
        gl.uniform3fv(bp.uniforms.uSec!, sec);
        gl.uniform3fv(bp.uniforms.uAcc!, acc);
        gl.uniform3fv(bp.uniforms.uGlow!, glow);
        gl.bindVertexArray(city.prim.vao);
        gl.drawArrays(gl.TRIANGLES, 0, city.prim.count);
      }

      // 四层体积雾
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      const gp = this.fogProg;
      gl.useProgram(gp.prog);
      gl.uniformMatrix4fv(gp.uniforms.uVp!, false, vp);
      gl.uniform1f(gp.uniforms.uTime!, elapsed);
      gl.uniform1f(gp.uniforms.uProg!, p);
      gl.uniform1f(gp.uniforms.uMode!, modeIdx);
      gl.uniform3fv(gp.uniforms.uBg!, bg);
      gl.uniform3fv(gp.uniforms.uPri!, pri);
      gl.uniform3fv(gp.uniforms.uSec!, sec);
      gl.uniform3fv(gp.uniforms.uGlow!, glow);
      gl.bindVertexArray(this.fogPrim.vao);
      for (const [ly, den] of [[0.42, 0.56], [1.18, 0.5], [2.05, 0.42], [3.05, 0.32]] as const) {
        gl.uniform1f(gp.uniforms.uLayerY!, ly);
        gl.uniform1f(gp.uniforms.uDensity!, den);
        gl.drawArrays(gl.TRIANGLES, 0, this.fogPrim.count);
      }
      gl.depthMask(true);
      gl.bindVertexArray(null);
      gl.flush();
      ctx2d.drawImage(canvas, 0, 0, w, h);
    } else {
      // 降级：纯色背景（与原实现一致）
      ctx2d.fillStyle = spec.palette.bg || "#030918";
      ctx2d.fillRect(0, 0, w, h);
    }

    this.drawLaserLayer(ctx2d, vp, w, h, spec, p, elapsed, sparks, modeIdx, loopMode, landmarks);
  }

  /** 2D 叠加层：激光带状描边 + 电弧分叉 + 火花/雾气 + 里程碑标注。 */
  private drawLaserLayer(
    ctx2d: CanvasRenderingContext2D,
    vp: Mat4,
    w: number,
    h: number,
    spec: { palette: CityPalette },
    p: number,
    elapsed: number,
    sparks: CitySpark[],
    modeIdx: number,
    loopMode: boolean,
    landmarks: Landmark[],
  ) {
    const curves = sampleCityLaserCurves(p, elapsed, modeIdx);

    ctx2d.save();
    ctx2d.globalCompositeOperation = "lighter";
    ctx2d.lineCap = "round";
    ctx2d.lineJoin = "round";

    curves.forEach((pts3, cIdx) => {
      const scr = pts3.map((pt) => projectPoint(vp, pt[0], pt[1], pt[2], w, h));

      const strokeRibbon = (widthPx: number, colorStr: string) => {
        ctx2d.strokeStyle = colorStr;
        ctx2d.lineWidth = widthPx;
        ctx2d.beginPath();
        let started = false;
        for (let i = 0; i < scr.length; i++) {
          const sp = scr[i];
          if (!sp || sp.sx < -120 || sp.sx > w + 120 || sp.sy < -120 || sp.sy > h + 120) {
            started = false;
            continue;
          }
          if (!started) {
            ctx2d.moveTo(sp.sx, sp.sy);
            started = true;
          } else ctx2d.lineTo(sp.sx, sp.sy);
        }
        ctx2d.stroke();
      };

      const mainCol = cIdx === 1 ? spec.palette.secondary : spec.palette.primary;
      strokeRibbon(loopMode ? 12 : 20, mainCol + "28");
      strokeRibbon(loopMode ? 5.5 : 9, spec.palette.glow + "88");
      strokeRibbon(loopMode ? 1.8 : 2.8, "#ffffff");

      // 电弧分叉
      ctx2d.strokeStyle = spec.palette.glow + "cc";
      ctx2d.lineWidth = loopMode ? 1.0 : 1.4;
      for (let i = 4; i < scr.length - 4; i += 6) {
        const a = scr[i];
        const b = scr[i + 3];
        if (!a || !b) continue;
        const jx = (a.sx + b.sx) * 0.5 + Math.sin(elapsed * 19.0 + i * 3.7) * (loopMode ? 7 : 13);
        const jy = (a.sy + b.sy) * 0.5 + Math.cos(elapsed * 23.0 + i * 2.3) * (loopMode ? 6 : 11);
        ctx2d.beginPath();
        ctx2d.moveTo(a.sx, a.sy);
        ctx2d.lineTo(jx, jy);
        ctx2d.lineTo(b.sx, b.sy);
        ctx2d.stroke();
      }

      const maxSparks = loopMode ? 55 : 150;
      if (sparks.length < maxSparks && p < 0.96) {
        for (let k = 0; k < (loopMode ? 2 : 5); k++) {
          const pick = pts3[Math.floor(Math.random() * pts3.length)];
          if (pick && Math.hypot(pick[0], pick[2]) < 17.5) {
            sparks.push({
              x: pick[0] + (Math.random() - 0.5) * 0.6,
              y: pick[1] + Math.random() * 1.4,
              z: pick[2] + (Math.random() - 0.5) * 0.6,
              vx: (Math.random() - 0.5) * 1.8,
              vy: 1.6 + Math.random() * 3.2,
              vz: (Math.random() - 0.5) * 1.8,
              r: 2.5 + Math.random() * 5.5,
              isMist: Math.random() < 0.52,
              life: 0,
              maxLife: 0.48 + Math.random() * 0.42,
            });
          }
        }
      }
    });

    // 粒子推进与绘制
    for (let s = sparks.length - 1; s >= 0; s--) {
      const sp = sparks[s]!;
      sp.life += 0.016;
      const maxL = sp.maxLife || 0.65;
      if (sp.life >= maxL) {
        sparks.splice(s, 1);
        continue;
      }
      sp.x += sp.vx * 0.016;
      sp.y += sp.vy * 0.016;
      sp.z += sp.vz * 0.016;
      const pt = projectPoint(vp, sp.x, sp.y, sp.z, w, h);
      if (!pt) continue;
      const fade = 1.0 - sp.life / maxL;
      if (sp.isMist) {
        const rad = (sp.r || 4) * (1.2 + sp.life * 2.4) * (loopMode ? 0.7 : 1.15);
        const g = ctx2d.createRadialGradient(pt.sx, pt.sy, 0.5, pt.sx, pt.sy, rad);
        g.addColorStop(0, spec.palette.glow + "44");
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx2d.fillStyle = g;
        ctx2d.beginPath();
        ctx2d.arc(pt.sx, pt.sy, rad, 0, Math.PI * 2);
        ctx2d.fill();
      } else {
        ctx2d.fillStyle = fade > 0.55 ? "#ffffff" : spec.palette.glow;
        ctx2d.globalAlpha = fade;
        ctx2d.beginPath();
        ctx2d.arc(pt.sx, pt.sy, loopMode ? 1.4 : 2.1, 0, Math.PI * 2);
        ctx2d.fill();
        ctx2d.globalAlpha = 1.0;
      }
    }

    // 里程碑标注（只在正式过场显示，循环预览会挡住界面）
    if (!loopMode) {
      ctx2d.globalCompositeOperation = "source-over";
      ctx2d.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
      landmarks.forEach(([lx, ly, lz, tag]) => {
        const sd = evalCitySignedDist(lx, lz, p, elapsed, modeIdx);
        if (sd > -0.2) return;
        const pt = projectPoint(vp, lx, ly, lz, w, h);
        if (!pt || pt.sx < 40 || pt.sx > w - 120 || pt.sy < 60 || pt.sy > h - 80) return;
        const pop = Math.min(1, (-sd - 0.2) * 0.8);
        ctx2d.globalAlpha = pop * 0.9;
        ctx2d.strokeStyle = spec.palette.glow;
        ctx2d.lineWidth = 1.2;
        ctx2d.strokeRect(pt.sx - 5, pt.sy - 5, 10, 10);
        ctx2d.beginPath();
        ctx2d.moveTo(pt.sx + 5, pt.sy - 5);
        ctx2d.lineTo(pt.sx + 18, pt.sy - 16);
        ctx2d.lineTo(pt.sx + 108, pt.sy - 16);
        ctx2d.stroke();
        ctx2d.fillStyle = "#e0f2fe";
        ctx2d.fillText(`${tag} · 迷雾净空`, pt.sx + 20, pt.sy - 20);
      });
      ctx2d.globalAlpha = 1.0;
    }
    ctx2d.restore();
  }

  /** 释放 GPU 资源。组件卸载时调用，避免长会话里泄漏 context。 */
  dispose() {
    const gl = this.gl;
    if (!gl) return;
    const del = (p: Prim | null) => p && gl.deleteVertexArray(p.vao);
    del(this.floorPrim);
    del(this.fogPrim);
    for (const c of this.cities) del(c.prim);
    for (const prog of [this.floorProg, this.bldgProg, this.fogProg]) {
      if (prog) gl.deleteProgram(prog.prog);
    }
    this.gl = null;
    this.canvas = null;
  }
}
