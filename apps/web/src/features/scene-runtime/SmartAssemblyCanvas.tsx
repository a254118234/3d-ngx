import { useEffect, useRef } from "react";
import type { TransitionAnimationSpec } from "../../services/transition/transition-registry";

type Vec3 = [number, number, number];

interface Spark3D {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: string;
}

interface CalloutAnchor {
  world: Vec3;
  tag: string;
  metric: string;
  color: string;
  side: "left" | "right";
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const p = clamp01(t);
  return 1 - Math.pow(1 - p, 3);
}

function easeInExpo(t: number): number {
  const p = clamp01(t);
  return p === 0 ? 0 : Math.pow(2, 10 * (p - 1));
}

function parseHexRgb(hex: string): Vec3 {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const num = Number.parseInt(full, 16) || 0x38bdf8;
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function hexToRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHexRgb(hex);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${clamp01(alpha).toFixed(3)})`;
}

/* ============================ 3D Matrix Math ============================ */

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  return new Float32Array([
    f / Math.max(0.2, aspect), 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0]): Float32Array {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen;
  zy /= zLen;
  zz /= zLen;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  let xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen;
  xy /= xLen;
  xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function mat4Mul(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let i = 0; i < 4; i += 1) {
    const ai0 = a[i]!;
    const ai1 = a[i + 4]!;
    const ai2 = a[i + 8]!;
    const ai3 = a[i + 12]!;
    for (let j = 0; j < 4; j += 1) {
      const bj = j * 4;
      out[bj + i] = ai0 * b[bj]! + ai1 * b[bj + 1]! + ai2 * b[bj + 2]! + ai3 * b[bj + 3]!;
    }
  }
  return out;
}

function mat4TRS(
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  sx: number,
  sy: number,
  sz: number,
): Float32Array {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);

  // R = Ry * Rx * Rz
  const r00 = cy * cz + syr * sxr * szr;
  const r01 = cx * szr;
  const r02 = -syr * cz + cy * sxr * szr;

  const r10 = -cy * szr + syr * sxr * cz;
  const r11 = cx * cz;
  const r12 = syr * szr + cy * sxr * cz;

  const r20 = syr * cx;
  const r21 = -sxr;
  const r22 = cy * cx;

  return new Float32Array([
    r00 * sx, r01 * sx, r02 * sx, 0,
    r10 * sy, r11 * sy, r12 * sy, 0,
    r20 * sz, r21 * sz, r22 * sz, 0,
    tx, ty, tz, 1,
  ]);
}

/** Build a transform aligning a unit Y-cylinder [-0.5..0.5] from point A to point B with diameter `diam` */
function mat4Segment(a: Vec3, b: Vec3, diam: number): Float32Array {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 0.001;
  const ux = dx / len;
  const uy = dy / len;
  const uz = dz / len;

  // Orthonormal basis with Y = u
  let refX = 0, refY = 0, refZ = 1;
  if (Math.abs(uz) > 0.92) {
    refX = 1;
    refZ = 0;
  }
  let xx = uy * refZ - uz * refY;
  let xy = uz * refX - ux * refZ;
  let xz = ux * refY - uy * refX;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen;
  xy /= xLen;
  xz /= xLen;

  const zx = xx * uy - xy * ux;
  const zy = xy * uz - xz * uy;
  const zz = xz * ux - xx * uz;

  const mx = (a[0] + b[0]) * 0.5;
  const my = (a[1] + b[1]) * 0.5;
  const mz = (a[2] + b[2]) * 0.5;

  return new Float32Array([
    xx * diam, xy * diam, xz * diam, 0,
    ux * len, uy * len, uz * len, 0,
    zx * diam, zy * diam, zz * diam, 0,
    mx, my, mz, 1,
  ]);
}

function project3D(
  vp: Float32Array,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
): { sx: number; sy: number; wClip: number; visible: boolean } {
  const cx = vp[0]! * x + vp[4]! * y + vp[8]! * z + vp[12]!;
  const cy = vp[1]! * x + vp[5]! * y + vp[9]! * z + vp[13]!;
  const cw = vp[3]! * x + vp[7]! * y + vp[11]! * z + vp[15]!;
  if (cw <= 0.12) return { sx: 0, sy: 0, wClip: cw, visible: false };
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    sx: (ndcX * 0.5 + 0.5) * w,
    sy: (0.5 - ndcY * 0.5) * h,
    wClip: cw,
    visible: ndcX >= -1.35 && ndcX <= 1.35 && ndcY >= -1.35 && ndcY <= 1.35,
  };
}

/* ==================== Procedural 3D Primitives (VAO) ==================== */

interface GlMeshPrim {
  vao: WebGLVertexArrayObject;
  count: number;
}

function createInterleavedVao(
  gl: WebGL2RenderingContext,
  data: Float32Array,
  posLoc: number,
  normLoc: number,
): GlMeshPrim {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const stride = 6 * 4;
  if (posLoc >= 0) {
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, stride, 0);
  }
  if (normLoc >= 0) {
    gl.enableVertexAttribArray(normLoc);
    gl.vertexAttribPointer(normLoc, 3, gl.FLOAT, false, stride, 3 * 4);
  }
  gl.bindVertexArray(null);
  return { vao, count: data.length / 6 };
}

function buildBoxVertices(): Float32Array {
  const faces: Array<{ n: Vec3; v: [Vec3, Vec3, Vec3, Vec3] }> = [
    { n: [0, 1, 0], v: [[-0.5, 0.5, -0.5], [-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
  ];
  const out: number[] = [];
  for (const f of faces) {
    const [a, b, c, d] = f.v;
    for (const p of [a, b, c, a, c, d]) {
      out.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2]);
    }
  }
  return new Float32Array(out);
}

function buildCylinderVertices(segs = 20): Float32Array {
  const out: number[] = [];
  const push = (p: Vec3, n: Vec3) => out.push(p[0], p[1], p[2], n[0], n[1], n[2]);
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0) * 0.5, s0 = Math.sin(a0) * 0.5;
    const c1 = Math.cos(a1) * 0.5, s1 = Math.sin(a1) * 0.5;
    const n0: Vec3 = [Math.cos(a0), 0, Math.sin(a0)];
    const n1: Vec3 = [Math.cos(a1), 0, Math.sin(a1)];

    // Side quad
    push([c0, -0.5, s0], n0);
    push([c1, -0.5, s1], n1);
    push([c1, 0.5, s1], n1);
    push([c0, -0.5, s0], n0);
    push([c1, 0.5, s1], n1);
    push([c0, 0.5, s0], n0);

    // Top cap
    push([0, 0.5, 0], [0, 1, 0]);
    push([c0, 0.5, s0], [0, 1, 0]);
    push([c1, 0.5, s1], [0, 1, 0]);

    // Bottom cap
    push([0, -0.5, 0], [0, -1, 0]);
    push([c1, -0.5, s1], [0, -1, 0]);
    push([c0, -0.5, s0], [0, -1, 0]);
  }
  return new Float32Array(out);
}

function buildTorusRingVertices(majorSegs = 28, minorSegs = 10, majorR = 0.5, minorR = 0.055): Float32Array {
  const out: number[] = [];
  const pt = (u: number, v: number): { p: Vec3; n: Vec3 } => {
    const cu = Math.cos(u), su = Math.sin(u);
    const cv = Math.cos(v), sv = Math.sin(v);
    const r = majorR + minorR * cv;
    return {
      p: [r * cu, minorR * sv, r * su],
      n: [cv * cu, sv, cv * su],
    };
  };
  for (let i = 0; i < majorSegs; i += 1) {
    const u0 = (i / majorSegs) * Math.PI * 2;
    const u1 = ((i + 1) / majorSegs) * Math.PI * 2;
    for (let j = 0; j < minorSegs; j += 1) {
      const v0 = (j / minorSegs) * Math.PI * 2;
      const v1 = ((j + 1) / minorSegs) * Math.PI * 2;
      const a = pt(u0, v0), b = pt(u1, v0), c = pt(u1, v1), d = pt(u0, v1);
      for (const x of [a, b, c, a, c, d]) {
        out.push(x.p[0], x.p[1], x.p[2], x.n[0], x.n[1], x.n[2]);
      }
    }
  }
  return new Float32Array(out);
}

function buildOctahedronVertices(): Float32Array {
  const top: Vec3 = [0, 0.65, 0];
  const bot: Vec3 = [0, -0.65, 0];
  const ring: Vec3[] = [
    [0.5, 0, 0],
    [0, 0, 0.5],
    [-0.5, 0, 0],
    [0, 0, -0.5],
  ];
  const out: number[] = [];
  const tri = (a: Vec3, b: Vec3, c: Vec3) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) out.push(p[0], p[1], p[2], nx, ny, nz);
  };
  for (let i = 0; i < 4; i += 1) {
    const cur = ring[i]!;
    const nxt = ring[(i + 1) % 4]!;
    tri(top, nxt, cur);
    tri(bot, cur, nxt);
  }
  return new Float32Array(out);
}

/* ==================== Shared Singleton WebGL2 Pipeline ==================== */

class SharedSmartAssemblyGL {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext | null = null;
  private meshProg: WebGLProgram | null = null;
  private floorProg: WebGLProgram | null = null;
  private boxPrim: GlMeshPrim | null = null;
  private cylPrim: GlMeshPrim | null = null;
  private ringPrim: GlMeshPrim | null = null;
  private octaPrim: GlMeshPrim | null = null;
  private floorPrim: GlMeshPrim | null = null;

  private uMesh: Record<string, WebGLUniformLocation | null> = {};
  private uFloor: Record<string, WebGLUniformLocation | null> = {};

  constructor() {
    this.canvas = document.createElement("canvas");
    try {
      this.gl = this.canvas.getContext("webgl2", {
        antialias: true,
        alpha: false,
        depth: true,
        powerPreference: "high-performance",
      });
    } catch {
      this.gl = null;
    }
    if (this.gl) {
      this.initPipeline(this.gl);
    }
  }

  private compileProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  private initPipeline(gl: WebGL2RenderingContext) {
    const floorVs = `#version 300 es
      precision highp float;
      in vec3 aPos;
      in vec3 aNorm;
      uniform mat4 uVp;
      out vec3 vWorld;
      void main() {
        vWorld = aPos;
        gl_Position = uVp * vec4(aPos, 1.0);
      }
    `;
    const floorFs = `#version 300 es
      precision highp float;
      in vec3 vWorld;
      uniform float uTime;
      uniform float uProgress;
      uniform vec3 uBg;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform vec3 uGlow;
      out vec4 outColor;
      void main() {
        vec2 xz = vWorld.xz;
        float dist = length(xz);

        // Screen-space derivative crisp holographic grids (0.75m sub-grid + 3.0m major grid)
        vec2 gSub = abs(fract(xz / 0.75 - 0.5) - 0.5) / max(fwidth(xz / 0.75), vec2(0.001));
        float lineSub = 1.0 - min(min(gSub.x, gSub.y), 1.0);

        vec2 gMaj = abs(fract(xz / 3.0 - 0.5) - 0.5) / max(fwidth(xz / 3.0), vec2(0.001));
        float lineMaj = 1.0 - min(min(gMaj.x, gMaj.y), 1.0);

        // Dual sweeping laser radar shockwaves
        float wave1 = exp(-abs(dist - mod(uTime * 7.2, 18.0)) * 2.2);
        float wave2 = exp(-abs(dist - mod(uTime * 7.2 + 9.0, 18.0)) * 2.6);

        // Central assembly reactor pad ring + angular ticks
        float padRing = exp(-abs(dist - 4.4) * 5.5) + 0.6 * exp(-abs(dist - 8.2) * 4.5);
        float ang = atan(xz.y, xz.x);
        float ticks = smoothstep(0.65, 0.95, sin(ang * 24.0 + uTime * 2.5)) * exp(-abs(dist - 4.75) * 7.0);

        // Magnetic AGV perimeter guide loop (rect +-6.6 x +-5.0)
        float dxTrack = abs(abs(xz.x) - 6.6);
        float dzTrack = abs(abs(xz.y) - 5.0);
        float onX = step(abs(xz.y), 5.15) * exp(-dxTrack * 9.0);
        float onZ = step(abs(xz.x), 6.75) * exp(-dzTrack * 9.0);
        float trackGlow = max(onX, onZ) * (0.65 + 0.35 * sin((xz.x + xz.y) * 3.0 - uTime * 10.0));

        vec3 col = uBg * 1.15;
        col += uPrimary * (lineSub * 0.12 + lineMaj * 0.42);
        col += uSecondary * (trackGlow * 0.75 + ticks * 0.65);
        col += uGlow * ((wave1 + wave2) * 0.55 + padRing * 0.58);
        col += uPrimary * exp(-dist * 0.22) * (0.22 + 0.12 * uProgress);

        float fog = exp(-dist * dist * 0.0026);
        outColor = vec4(mix(uBg, col, fog), 1.0);
      }
    `;

    const meshVs = `#version 300 es
      precision highp float;
      in vec3 aPos;
      in vec3 aNorm;
      uniform mat4 uVp;
      uniform mat4 uModel;
      out vec3 vWorldPos;
      out vec3 vNormal;
      void main() {
        vec4 wp = uModel * vec4(aPos, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(uModel) * aNorm);
        gl_Position = uVp * wp;
      }
    `;
    const meshFs = `#version 300 es
      precision highp float;
      in vec3 vWorldPos;
      in vec3 vNormal;
      uniform vec3 uEye;
      uniform vec3 uAlbedo;
      uniform vec3 uRimColor;
      uniform float uEmissive;
      uniform float uSliceY;
      uniform float uUseSlicer;
      uniform float uTime;
      out vec4 outColor;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(uEye - vWorldPos);

        vec3 L1 = normalize(vec3(0.55, 0.88, 0.48));
        vec3 L2 = normalize(vec3(-0.68, 0.42, -0.58));
        float diff1 = max(dot(N, L1), 0.0);
        float diff2 = max(dot(N, L2), 0.0);

        vec3 H = normalize(L1 + V);
        float spec = pow(max(dot(N, H), 0.0), 46.0) * 0.75;
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.25);

        vec3 hemi = mix(vec3(0.08, 0.13, 0.24), vec3(0.38, 0.52, 0.72), N.y * 0.5 + 0.5);
        vec3 lit = uAlbedo * (hemi * 0.72 + diff1 * 0.85 + diff2 * 0.32 * uRimColor)
                 + vec3(spec)
                 + uRimColor * fresnel * 0.78
                 + uAlbedo * uEmissive;

        float alpha = 1.0;
        if (uUseSlicer > 0.5) {
          float dy = vWorldPos.y - uSliceY;
          if (abs(dy) < 0.16) {
            float band = 1.0 - abs(dy) / 0.16;
            lit = mix(lit, vec3(0.92, 0.99, 1.0) + uRimColor * 1.4, band * 0.95);
          } else if (dy > 0.16) {
            float scan = 0.5 + 0.5 * sin(vWorldPos.y * 30.0 - uTime * 22.0);
            lit = uRimColor * (0.35 + 0.65 * fresnel + 0.35 * scan);
            alpha = 0.28 + 0.25 * fresnel;
          }
        }
        outColor = vec4(lit, alpha);
      }
    `;

    this.floorProg = this.compileProgram(gl, floorVs, floorFs);
    this.meshProg = this.compileProgram(gl, meshVs, meshFs);
    if (!this.floorProg || !this.meshProg) {
      this.gl = null;
      return;
    }

    const floorPos = gl.getAttribLocation(this.floorProg, "aPos");
    const floorNorm = gl.getAttribLocation(this.floorProg, "aNorm");
    const R = 36;
    const floorVerts = new Float32Array([
      -R, 0, -R, 0, 1, 0,
      -R, 0, R, 0, 1, 0,
      R, 0, R, 0, 1, 0,
      -R, 0, -R, 0, 1, 0,
      R, 0, R, 0, 1, 0,
      R, 0, -R, 0, 1, 0,
    ]);
    this.floorPrim = createInterleavedVao(gl, floorVerts, floorPos, floorNorm);

    const mPos = gl.getAttribLocation(this.meshProg, "aPos");
    const mNorm = gl.getAttribLocation(this.meshProg, "aNorm");
    this.boxPrim = createInterleavedVao(gl, buildBoxVertices(), mPos, mNorm);
    this.cylPrim = createInterleavedVao(gl, buildCylinderVertices(20), mPos, mNorm);
    this.ringPrim = createInterleavedVao(gl, buildTorusRingVertices(28, 10, 0.5, 0.055), mPos, mNorm);
    this.octaPrim = createInterleavedVao(gl, buildOctahedronVertices(), mPos, mNorm);

    for (const k of ["uVp", "uTime", "uProgress", "uBg", "uPrimary", "uSecondary", "uGlow"]) {
      this.uFloor[k] = gl.getUniformLocation(this.floorProg, k);
    }
    for (const k of ["uVp", "uModel", "uEye", "uAlbedo", "uRimColor", "uEmissive", "uSliceY", "uUseSlicer", "uTime"]) {
      this.uMesh[k] = gl.getUniformLocation(this.meshProg, k);
    }
  }

  renderScene(params: {
    pixelW: number;
    pixelH: number;
    vp: Float32Array;
    eye: Vec3;
    spec: TransitionAnimationSpec;
    progress: number;
    elapsed: number;
    fanSpin: number;
  }): { anchors: CalloutAnchor[]; weldTargets: Vec3[]; fanTops: Vec3[]; hubPos: Vec3; iotSources: Vec3[] } | null {
    const gl = this.gl;
    if (!gl || !this.floorProg || !this.meshProg || !this.boxPrim || !this.cylPrim || !this.ringPrim || !this.octaPrim || !this.floorPrim) {
      return null;
    }

    const { pixelW, pixelH, vp, eye, spec, progress: p, elapsed, fanSpin } = params;
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }

    const bgRgb = parseHexRgb(spec.palette.bg);
    const priRgb = parseHexRgb(spec.palette.primary);
    const secRgb = parseHexRgb(spec.palette.secondary);
    const accRgb = parseHexRgb(spec.palette.accent);
    const glowRgb = parseHexRgb(spec.palette.glow);
    const steelDark: Vec3 = [0.16, 0.22, 0.33];
    const steelLight: Vec3 = [0.64, 0.74, 0.86];
    const safetyAmber: Vec3 = [0.96, 0.62, 0.08];

    gl.viewport(0, 0, pixelW, pixelH);
    gl.clearColor(bgRgb[0], bgRgb[1], bgRgb[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // 1. Cyber Holographic Ground Plane
    gl.useProgram(this.floorProg);
    gl.uniformMatrix4fv(this.uFloor.uVp!, false, vp);
    gl.uniform1f(this.uFloor.uTime!, elapsed);
    gl.uniform1f(this.uFloor.uProgress!, p);
    gl.uniform3fv(this.uFloor.uBg!, bgRgb);
    gl.uniform3fv(this.uFloor.uPrimary!, priRgb);
    gl.uniform3fv(this.uFloor.uSecondary!, secRgb);
    gl.uniform3fv(this.uFloor.uGlow!, glowRgb);
    gl.bindVertexArray(this.floorPrim.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.floorPrim.count);

    // 2. 3D Industrial & AIoT Mesh Pass
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(this.uMesh.uVp!, false, vp);
    gl.uniform3fv(this.uMesh.uEye!, eye);
    gl.uniform1f(this.uMesh.uTime!, elapsed);
    const sliceY = 0.05 + easeOutCubic(clamp01(p * 1.28)) * 4.6;
    gl.uniform1f(this.uMesh.uSliceY!, sliceY);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const drawPrim = (
      prim: GlMeshPrim,
      model: Float32Array,
      albedo: Vec3,
      rim: Vec3 = glowRgb,
      emissive = 0.08,
      sliced = false,
    ) => {
      gl.uniformMatrix4fv(this.uMesh.uModel!, false, model);
      gl.uniform3fv(this.uMesh.uAlbedo!, albedo);
      gl.uniform3fv(this.uMesh.uRimColor!, rim);
      gl.uniform1f(this.uMesh.uEmissive!, emissive);
      gl.uniform1f(this.uMesh.uUseSlicer!, sliced ? 1.0 : 0.0);
      gl.bindVertexArray(prim.vao);
      gl.drawArrays(gl.TRIANGLES, 0, prim.count);
    };

    const anchors: CalloutAnchor[] = [];
    const weldTargets: Vec3[] = [];
    const fanTops: Vec3[] = [];
    const iotSources: Vec3[] = [];

    // --- A. Central Digital-Twin Plinth & Domain Equipment Cluster (Laser Sliced!) ---
    drawPrim(this.boxPrim, mat4TRS(0, 0.14, 0, 0, 0, 0, 7.2, 0.28, 4.6), steelDark, priRgb, 0.12, false);
    drawPrim(this.boxPrim, mat4TRS(0, 0.29, 0, 0, 0, 0, 6.85, 0.04, 4.25), priRgb, glowRgb, 0.65, false);

    if (spec.domain === "hvac") {
      // Illuminated Cryo-Blue Supply & Thermal-Orange Return Cylindrical Headers (DN350)
      const cryoBlue: Vec3 = [0.14, 0.68, 0.98];
      const warmOrange: Vec3 = [0.98, 0.48, 0.16];
      drawPrim(this.cylPrim, mat4Segment([-3.1, 0.62, -1.78], [3.1, 0.62, -1.78], 0.32), cryoBlue, glowRgb, 0.48, true);
      drawPrim(this.cylPrim, mat4Segment([-3.1, 0.62, 1.78], [3.1, 0.62, 1.78], 0.32), warmOrange, accRgb, 0.48, true);

      // 6 Modular Scroll Heat-Pump Chiller Cabinets + V-Bank Coils + HMI Screens
      for (let ix = -1; ix <= 1; ix += 1) {
        for (let iz = -0.78; iz <= 0.79; iz += 1.56) {
          const ux = ix * 1.85;
          const uz = iz;
          const drop = (1 - easeOutCubic(clamp01((p - (ix + 1) * 0.09) * 2.2))) * 1.65;
          drawPrim(this.boxPrim, mat4TRS(ux, 1.05 + drop, uz, 0, 0, 0, 1.38, 1.48, 1.08), steelDark, priRgb, 0.14, true);
          drawPrim(this.boxPrim, mat4TRS(ux, 1.32 + drop, uz, 0, 0, 0, 1.42, 0.12, 1.12), priRgb, glowRgb, 0.55, true);
          // Front glowing HMI PLC status screen
          const screenZ = uz + (uz > 0 ? 0.55 : -0.55);
          drawPrim(this.boxPrim, mat4TRS(ux, 1.02 + drop, screenZ, 0, 0, 0, 0.46, 0.34, 0.04), glowRgb, glowRgb, 0.9, true);
          fanTops.push([ux, 1.84 + drop, uz]);
        }
      }
      iotSources.push([-1.85, 1.8, -0.78], [1.85, 1.8, 0.78], [0, 0.65, -1.78], [0, 0.65, 1.78]);
    } else if (spec.domain === "factory") {
      // 3 Smart CNC / Flexible Cells + 3 Liquid-Cooled BESS Megapack Storage Cubes
      for (let ix = -1; ix <= 1; ix += 1) {
        const ux = ix * 1.9;
        const drop = (1 - easeOutCubic(clamp01((p - (ix + 1) * 0.08) * 2.2))) * 1.5;
        drawPrim(this.boxPrim, mat4TRS(ux, 1.12 + drop, -0.78, 0, 0, 0, 1.46, 1.62, 1.18), steelDark, priRgb, 0.16, true);
        drawPrim(this.boxPrim, mat4TRS(ux, 1.15 + drop, -0.17, 0, 0, 0, 1.05, 0.72, 0.05), secRgb, glowRgb, 0.75, true);
        // BESS Energy Storage Megapack on +Z side with glowing green SOC bars
        drawPrim(this.boxPrim, mat4TRS(ux, 0.94 + drop * 0.7, 0.88, 0, 0, 0, 1.36, 1.26, 0.98), steelLight, accRgb, 0.15, true);
        drawPrim(this.boxPrim, mat4TRS(ux, 0.98 + drop * 0.7, 1.39, 0, 0, 0, 0.95, 0.18, 0.04), accRgb, glowRgb, 0.95, true);
        fanTops.push([ux, 1.96 + drop, -0.78]);
        if (ix !== 0) fanTops.push([ux, 1.6 + drop * 0.7, 0.88]);
      }
      iotSources.push([-1.9, 1.9, -0.78], [1.9, 1.9, -0.78], [0, 1.5, 0.88], [-1.9, 1.5, 0.88]);
    } else if (spec.domain === "env") {
      // Tall Multi-Spectral Atmospheric LiDAR Spire + 4 Cleanroom Bio/Air/Water Pods
      const towerH = 2.9 * easeOutCubic(clamp01(p * 1.7));
      drawPrim(this.cylPrim, mat4TRS(0, 0.3 + towerH * 0.5, 0, 0, 0, 0, 1.35, towerH, 1.35), steelDark, priRgb, 0.2, true);
      drawPrim(this.ringPrim, mat4TRS(0, 0.3 + towerH * 0.65, 0, 0, elapsed * 2.2, 0, 1.95, 1.95, 1.95), priRgb, glowRgb, 0.85, true);
      drawPrim(this.octaPrim, mat4TRS(0, 0.55 + towerH, 0, 0, elapsed * 3.1, 0, 0.85, 0.85, 0.85), glowRgb, glowRgb, 0.95, true);

      const podCoords: Array<[number, number]> = [
        [-2.05, -0.95],
        [2.05, -0.95],
        [-2.05, 0.95],
        [2.05, 0.95],
      ];
      /*
       * 非空断言的依据：函数开头（约 587 行）有
       * `if (!gl || ... || !this.cylPrim || !this.ringPrim ...) return null;`
       * 但那是属性访问，TS 在**闭包内**会丢弃这个窄化（属性随时可能被改），
       * 所以这里必须显式标注。
       */
      const cylPrim = this.cylPrim;
      const ringPrim = this.ringPrim;
      podCoords.forEach(([px, pz], idx) => {
        const drop = (1 - easeOutCubic(clamp01((p - idx * 0.08) * 2.2))) * 1.4;
        drawPrim(cylPrim, mat4TRS(px, 0.9 + drop, pz, 0, 0, 0, 1.28, 1.18, 1.28), steelDark, secRgb, 0.18, true);
        drawPrim(ringPrim, mat4TRS(px, 1.48 + drop, pz, 0, 0, 0, 1.32, 1.0, 1.32), priRgb, glowRgb, 0.78, true);
        fanTops.push([px, 1.54 + drop, pz]);
        iotSources.push([px, 1.5, pz]);
      });
    } else {
      for (let i = 0; i < 4; i += 1) {
        const ux = i % 2 === 0 ? -1.75 : 1.75;
        const uz = i < 2 ? -0.85 : 0.85;
        const drop = (1 - easeOutCubic(clamp01((p - i * 0.08) * 2.1))) * 1.45;
        drawPrim(this.boxPrim, mat4TRS(ux, 1.02 + drop, uz, 0, 0, 0, 1.52, 1.44, 1.12), steelDark, priRgb, 0.2, true);
        fanTops.push([ux, 1.78 + drop, uz]);
        iotSources.push([ux, 1.75, uz]);
      }
    }

    // --- B. Overhead Heavy Smart Gantry Bridge Crane (智能跨跨度龙门天车) ---
    if (spec.actors.gantryCrane !== false) {
      const gxSpan = 5.35;
      const gzSpan = 2.65;
      const gHeight = 4.55;
      for (const sx of [-gxSpan, gxSpan]) {
        for (const sz of [-gzSpan, gzSpan]) {
          drawPrim(this.boxPrim, mat4TRS(sx, gHeight * 0.5, sz, 0, 0, 0, 0.24, gHeight, 0.24), steelDark, secRgb, 0.1);
        }
        drawPrim(this.boxPrim, mat4TRS(sx, gHeight, 0, 0, 0, 0, 0.28, 0.28, gzSpan * 2 + 0.3), steelLight, priRgb, 0.18);
      }
      // Longitudinal overhead rails
      for (const sz of [-gzSpan, gzSpan]) {
        drawPrim(this.boxPrim, mat4TRS(0, gHeight + 0.16, sz, 0, 0, 0, gxSpan * 2 + 0.4, 0.22, 0.22), safetyAmber, glowRgb, 0.28);
      }
      // Moving cross-bridge trolley
      const trolleyX = Math.sin(elapsed * 1.45) * 2.15;
      drawPrim(this.boxPrim, mat4TRS(trolleyX, gHeight + 0.28, 0, 0, 0, 0, 0.58, 0.26, gzSpan * 2 + 0.2), safetyAmber, glowRgb, 0.38);
      drawPrim(this.boxPrim, mat4TRS(trolleyX, gHeight + 0.12, Math.cos(elapsed * 1.9) * 0.75, 0, 0, 0, 0.72, 0.32, 0.72), priRgb, glowRgb, 0.65);
      anchors.push({
        world: [trolleyX, gHeight + 0.35, 0],
        tag: "SMART GANTRY CRANE",
        metric: `HOIST SYNC · ${(p * 100).toFixed(0)}%`,
        color: spec.palette.secondary,
        side: "left",
      });
    }

    // --- C. High-RPM 3D Ducted Axial Fans / Turbines (导流筒 8 叶片高速风机) ---
    const maxFans = Math.min(spec.actors.axialFans, fanTops.length);
    for (let fi = 0; fi < maxFans; fi += 1) {
      const [fx, fy, fz] = fanTops[fi]!;
      // Cylindrical turbine shroud + glowing stator lip + central spinner cone
      drawPrim(this.cylPrim, mat4TRS(fx, fy + 0.1, fz, 0, 0, 0, 0.92, 0.22, 0.92), steelDark, glowRgb, 0.22);
      drawPrim(this.ringPrim, mat4TRS(fx, fy + 0.22, fz, 0, 0, 0, 0.94, 1.0, 0.94), priRgb, glowRgb, 0.85);
      drawPrim(this.cylPrim, mat4TRS(fx, fy + 0.18, fz, 0, 0, 0, 0.22, 0.24, 0.22), glowRgb, glowRgb, 0.9);
      // 8 pitched 3D rotor blades
      for (let b = 0; b < 8; b += 1) {
        const ang = fanSpin + fi * 0.6 + (b * Math.PI) / 4;
        const bx = fx + Math.cos(ang) * 0.24;
        const bz = fz + Math.sin(ang) * 0.24;
        drawPrim(
          this.boxPrim,
          mat4TRS(bx, fy + 0.15, bz, 0.32, -ang, 0, 0.36, 0.03, 0.11),
          steelLight,
          glowRgb,
          0.45,
        );
      }
      if (fi === 0) {
        const rpm = Math.round(420 + 1980 * easeOutCubic(p));
        anchors.push({
          world: [fx, fy + 0.45, fz],
          tag: "AXIAL TURBINE #1",
          metric: `${rpm} RPM · CFD OK`,
          color: spec.palette.glow,
          side: "right",
        });
      }
    }

    // --- D. Dual High-Speed Automated Production Lines + AI Vision Portals (产线) ---
    for (let li = 0; li < spec.actors.conveyorLines; li += 1) {
      const zLane = li === 0 ? -3.55 : 3.55;
      const dir = li === 0 ? 1 : -1;
      // Steel conveyor bed + glowing side guide rails + support legs
      drawPrim(this.boxPrim, mat4TRS(0, 0.32, zLane, 0, 0, 0, 12.2, 0.18, 1.06), steelDark, secRgb, 0.15);
      drawPrim(this.boxPrim, mat4TRS(0, 0.43, zLane - 0.52, 0, 0, 0, 12.2, 0.06, 0.06), secRgb, glowRgb, 0.85);
      drawPrim(this.boxPrim, mat4TRS(0, 0.43, zLane + 0.52, 0, 0, 0, 12.2, 0.06, 0.06), secRgb, glowRgb, 0.85);
      for (let lx = -5; lx <= 5; lx += 2.5) {
        drawPrim(this.cylPrim, mat4TRS(lx, 0.16, zLane - 0.42, 0, 0, 0, 0.1, 0.32, 0.1), steelLight, secRgb, 0.08);
        drawPrim(this.cylPrim, mat4TRS(lx, 0.16, zLane + 0.42, 0, 0, 0, 0.1, 0.32, 0.1), steelLight, secRgb, 0.08);
      }

      // 4 Advancing 3D Multi-Layer Workpiece Modules per Line
      for (let m = 0; m < 4; m += 1) {
        const u = (elapsed * 0.32 + m * 0.25) % 1;
        const mx = dir > 0 ? -5.4 + u * 10.8 : 5.4 - u * 10.8;
        const energized = u > 0.45;
        drawPrim(
          this.boxPrim,
          mat4TRS(mx, 0.66, zLane, 0, 0, 0, 0.86, 0.48, 0.72),
          energized ? priRgb : steelLight,
          energized ? glowRgb : accRgb,
          energized ? 0.52 : 0.15,
        );
        drawPrim(
          this.cylPrim,
          mat4TRS(mx, 0.96, zLane, 0, elapsed * 3, 0, 0.42, 0.14, 0.42),
          energized ? glowRgb : accRgb,
          glowRgb,
          0.82,
        );
      }

      // AI 3D Machine-Vision Laser Inspection Portal Arch
      const gx = li === 0 ? -0.45 : 0.45;
      drawPrim(this.boxPrim, mat4TRS(gx, 1.12, zLane - 0.64, 0, 0, 0, 0.24, 1.65, 0.2), steelLight, priRgb, 0.25);
      drawPrim(this.boxPrim, mat4TRS(gx, 1.12, zLane + 0.64, 0, 0, 0, 0.24, 1.65, 0.2), steelLight, priRgb, 0.25);
      drawPrim(this.boxPrim, mat4TRS(gx, 1.98, zLane, 0, 0, 0, 0.34, 0.22, 1.52), priRgb, glowRgb, 0.72);
      iotSources.push([gx, 2.05, zLane]);
    }

    // --- E. Heavy 6-Axis Articulated 3D Industrial Robotic Arms (重型六轴机械臂) ---
    const armBases: Array<[number, number, number, number]> = [
      [-4.25, -1.65, -1.85, -0.65],
      [4.25, -1.65, 1.85, -0.65],
      [-4.25, 1.65, -1.85, 0.65],
      [4.25, 1.65, 1.85, 0.65],
    ];
    for (let ai = 0; ai < Math.min(spec.actors.roboticArms, armBases.length); ai += 1) {
      const [bx, bz, txBase, tzBase] = armBases[ai]!;
      const s1 = Math.sin(elapsed * 3.6 + ai * 1.6);
      const c1 = Math.cos(elapsed * 2.9 + ai * 1.1);

      const baseTop: Vec3 = [bx, 0.56, bz];
      const elbow: Vec3 = [
        bx * 0.74 + s1 * 0.24,
        2.28 + 0.26 * c1,
        bz * 0.76 + c1 * 0.22,
      ];
      const wrist: Vec3 = [
        txBase * 1.28 + s1 * 0.38,
        1.78 + 0.28 * Math.sin(elapsed * 4.8 + ai),
        tzBase * 1.12 + c1 * 0.32,
      ];
      const weldPt: Vec3 = [
        txBase * 0.92 + s1 * 0.32,
        1.18 + 0.22 * c1,
        tzBase * 0.88 + c1 * 0.25,
      ];
      weldTargets.push(wrist, weldPt);
      iotSources.push(elbow);

      // Rotating pedestal + glowing torque ring
      drawPrim(this.cylPrim, mat4TRS(bx, 0.24, bz, 0, elapsed + ai, 0, 1.02, 0.48, 1.02), steelDark, accRgb, 0.16);
      drawPrim(this.ringPrim, mat4TRS(bx, 0.5, bz, 0, 0, 0, 1.08, 1.0, 1.08), accRgb, glowRgb, 0.85);
      // Shoulder servo drum
      drawPrim(this.cylPrim, mat4TRS(bx, 0.68, bz, Math.PI * 0.5, 0, 0, 0.52, 0.56, 0.52), safetyAmber, glowRgb, 0.35);
      // Heavy lower boom + elbow servo drum + tapered forearm + wrist gripper
      drawPrim(this.cylPrim, mat4Segment(baseTop, elbow, 0.32), safetyAmber, glowRgb, 0.32);
      drawPrim(this.cylPrim, mat4TRS(elbow[0], elbow[1], elbow[2], Math.PI * 0.5, 0, 0, 0.46, 0.48, 0.46), steelLight, priRgb, 0.35);
      drawPrim(this.cylPrim, mat4Segment(elbow, wrist, 0.23), priRgb, glowRgb, 0.45);
      drawPrim(this.boxPrim, mat4TRS(wrist[0], wrist[1], wrist[2], 0.4, elapsed * 4, 0, 0.34, 0.24, 0.34), glowRgb, glowRgb, 0.92);

      if (ai === 0) {
        anchors.push({
          world: [elbow[0], elbow[1] + 0.35, elbow[2]],
          tag: "6-AXIS ROBOT ARM",
          metric: "PLASMA WELD · 2480°C",
          color: spec.palette.accent,
          side: "left",
        });
      }
    }

    // --- F. 3D Autonomous Hydraulic Forklifts (带四轮/护顶架/双门架/升降货叉的 3D 智能叉车) ---
    for (let fk = 0; fk < spec.actors.forklifts; fk += 1) {
      const side = fk === 0 ? -1 : 1;
      const travel = 0.5 + 0.5 * Math.sin(elapsed * 1.75 + fk * 2.2);
      const fx = side * (5.6 - travel * 1.45);
      const fz = fk === 0 ? 2.15 : -2.15;
      const dirX = -side;

      // Sculpted counterweight chassis + 4 cylindrical wheels + overhead roll-cage
      drawPrim(this.boxPrim, mat4TRS(fx, 0.36, fz, 0, 0, 0, 1.24, 0.46, 0.86), safetyAmber, glowRgb, 0.3);
      drawPrim(this.boxPrim, mat4TRS(fx - dirX * 0.46, 0.52, fz, 0, 0, 0, 0.38, 0.52, 0.84), steelDark, accRgb, 0.15);
      drawPrim(this.boxPrim, mat4TRS(fx - dirX * 0.08, 0.92, fz, 0, 0, 0, 0.78, 0.68, 0.78), steelDark, secRgb, 0.12);
      // Flashing roof beacon
      drawPrim(
        this.cylPrim,
        mat4TRS(fx - dirX * 0.08, 1.32, fz, 0, 0, 0, 0.18, 0.14, 0.18),
        [1.0, 0.82, 0.12],
        glowRgb,
        0.75 + 0.55 * Math.sin(elapsed * 16 + fk),
      );
      // 4 rubber tires
      for (const wxOff of [-0.4, 0.4]) {
        for (const wzOff of [-0.44, 0.44]) {
          drawPrim(
            this.cylPrim,
            mat4TRS(fx + wxOff, 0.18, fz + wzOff, Math.PI * 0.5, 0, 0, 0.36, 0.14, 0.36),
            [0.12, 0.15, 0.2],
            secRgb,
            0.1,
          );
        }
      }
      // Twin vertical chrome hydraulic mast rails + dynamically lifting forks & crate
      const mastX = fx + dirX * 0.68;
      drawPrim(this.cylPrim, mat4TRS(mastX, 0.86, fz - 0.26, 0, 0, 0, 0.1, 1.62, 0.1), steelLight, glowRgb, 0.3);
      drawPrim(this.cylPrim, mat4TRS(mastX, 0.86, fz + 0.26, 0, 0, 0, 0.1, 1.62, 0.1), steelLight, glowRgb, 0.3);

      const liftY = 0.28 + 0.92 * (0.5 + 0.5 * Math.sin(elapsed * 2.9 + fk));
      drawPrim(this.boxPrim, mat4TRS(mastX + dirX * 0.34, liftY, fz - 0.22, 0, 0, 0, 0.68, 0.06, 0.12), steelLight, glowRgb, 0.4);
      drawPrim(this.boxPrim, mat4TRS(mastX + dirX * 0.34, liftY, fz + 0.22, 0, 0, 0, 0.68, 0.06, 0.12), steelLight, glowRgb, 0.4);
      drawPrim(this.boxPrim, mat4TRS(mastX + dirX * 0.38, liftY + 0.34, fz, 0, 0, 0, 0.62, 0.58, 0.62), priRgb, glowRgb, 0.58);

      if (fk === 0) {
        anchors.push({
          world: [fx, 1.55, fz],
          tag: "AUTONOMOUS FORKLIFT",
          metric: `LIFT ${(liftY * 1.4).toFixed(2)}m · 1.5T`,
          color: "#fbbf24",
          side: "left",
        });
      }
    }

    // --- G. 3D Laser-SLAM AGV Smart Carts (底盘霓虹灯带 + 旋转激光雷达塔 AGV 小车) ---
    const agvCount = spec.actors.agvCarts;
    const rx = 6.6;
    const rz = 5.0;
    for (let ci = 0; ci < agvCount; ci += 1) {
      const u = ((elapsed * 0.18 + ci / Math.max(1, agvCount)) % 1) * 4;
      let ax = 0, az = 0, heading = 0;
      if (u < 1) {
        ax = -rx + u * 2 * rx; az = -rz; heading = 0;
      } else if (u < 2) {
        ax = rx; az = -rz + (u - 1) * 2 * rz; heading = -Math.PI * 0.5;
      } else if (u < 3) {
        ax = rx - (u - 2) * 2 * rx; az = rz; heading = Math.PI;
      } else {
        ax = -rx; az = rz - (u - 3) * 2 * rz; heading = Math.PI * 0.5;
      }

      // Neon underglow skirt + low-slung beveled chassis + payload pod + spinning LiDAR dome
      drawPrim(this.boxPrim, mat4TRS(ax, 0.07, az, 0, heading, 0, 1.06, 0.06, 0.76), glowRgb, glowRgb, 0.95);
      drawPrim(this.boxPrim, mat4TRS(ax, 0.2, az, 0, heading, 0, 0.98, 0.2, 0.7), steelDark, secRgb, 0.25);
      drawPrim(this.boxPrim, mat4TRS(ax - Math.cos(heading) * 0.08, 0.44, az + Math.sin(heading) * 0.08, 0, heading, 0, 0.56, 0.3, 0.52), secRgb, glowRgb, 0.55);
      drawPrim(this.cylPrim, mat4TRS(ax + Math.cos(heading) * 0.32, 0.38, az - Math.sin(heading) * 0.32, 0, elapsed * 12, 0, 0.22, 0.16, 0.22), glowRgb, glowRgb, 0.95);

      if (ci === 0) {
        anchors.push({
          world: [ax, 0.72, az],
          tag: "SLAM AGV FLEET",
          metric: "POSE ±0.6cm · 1.8m/s",
          color: spec.palette.secondary,
          side: "right",
        });
      }
    }

    // --- H. 3D Articulated Exoskeleton AR Engineers (11 部件外骨骼行走巡检工程师) ---
    for (let ei = 0; ei < spec.actors.engineers; ei += 1) {
      const zWalk = ei % 2 === 0 ? 4.35 : -4.35;
      const phase = elapsed * 0.85 + ei * 2.1;
      const ex = Math.sin(phase) * 3.4;
      const walkDir = Math.cos(phase) >= 0 ? 1 : -1;
      const yaw = walkDir > 0 ? 0 : Math.PI;
      const swing = Math.sin(elapsed * 7.8 + ei * 1.7) * 0.32;

      // Boots + Legs + Armored Torso + Glowing Spine Core + Helmet + Glowing Cyan Visor + Tablet Arm
      drawPrim(this.cylPrim, mat4Segment([ex - swing * 0.45, 0.08, zWalk - 0.12], [ex, 0.64, zWalk - 0.1], 0.13), steelDark, secRgb, 0.15);
      drawPrim(this.cylPrim, mat4Segment([ex + swing * 0.45, 0.08, zWalk + 0.12], [ex, 0.64, zWalk + 0.1], 0.13), steelDark, secRgb, 0.15);
      drawPrim(this.boxPrim, mat4TRS(ex, 0.92, zWalk, 0, yaw, 0, 0.28, 0.52, 0.36), steelLight, priRgb, 0.22);
      // Glowing exo-spine power pack
      drawPrim(this.boxPrim, mat4TRS(ex - walkDir * 0.16, 0.95, zWalk, 0, yaw, 0, 0.08, 0.32, 0.18), glowRgb, glowRgb, 0.95);
      // Helmet + visor
      drawPrim(this.cylPrim, mat4TRS(ex, 1.32, zWalk, 0, yaw, 0, 0.26, 0.26, 0.26), steelLight, glowRgb, 0.3);
      drawPrim(this.boxPrim, mat4TRS(ex + walkDir * 0.12, 1.33, zWalk, 0, yaw, 0, 0.08, 0.09, 0.22), glowRgb, glowRgb, 1.0);
      // Raised forearm holding holographic AR tablet towards center twin
      const lookSign = zWalk > 0 ? -1 : 1;
      const handPos: Vec3 = [ex + walkDir * 0.24, 1.02, zWalk + lookSign * 0.34];
      drawPrim(this.cylPrim, mat4Segment([ex, 1.1, zWalk + lookSign * 0.18], handPos, 0.1), steelLight, priRgb, 0.2);
      drawPrim(this.boxPrim, mat4TRS(handPos[0], handPos[1] + 0.04, handPos[2], 0.5, 0, 0, 0.24, 0.03, 0.18), glowRgb, glowRgb, 0.95);

      if (ei === 0) {
        anchors.push({
          world: [ex, 1.62, zWalk],
          tag: "AR EXO-ENGINEER",
          metric: "IR THERMO · SYNC",
          color: spec.palette.primary,
          side: "right",
        });
      }
    }

    // --- I. Quad-Rotor AIoT Inspection Drones (四旋翼巡检无人机) ---
    for (let di = 0; di < spec.actors.drones; di += 1) {
      const dAng = elapsed * 1.25 + (di * Math.PI * 2) / Math.max(1, spec.actors.drones);
      const dx = Math.cos(dAng) * 4.55;
      const dz = Math.sin(dAng) * 3.25;
      const dy = 3.65 + 0.22 * Math.sin(elapsed * 3.8 + di);
      drawPrim(this.boxPrim, mat4TRS(dx, dy, dz, 0.12, -dAng, 0.12, 0.42, 0.12, 0.28), steelLight, glowRgb, 0.4);
      const rotorOffsets: Array<[number, number]> = [
        [-0.36, -0.36],
        [0.36, -0.36],
        [-0.36, -0.36 * -1],
        [0.36, 0.36],
      ];
      for (const [ox, oz] of rotorOffsets) {
        drawPrim(this.cylPrim, mat4Segment([dx, dy, dz], [dx + ox, dy + 0.04, dz + oz], 0.045), steelDark, secRgb, 0.2);
        drawPrim(this.ringPrim, mat4TRS(dx + ox, dy + 0.05, dz + oz, 0, elapsed * 18, 0, 0.32, 1.0, 0.32), glowRgb, glowRgb, 0.9);
      }
      iotSources.push([dx, dy, dz]);
    }

    // --- J. 3-Ring Gyroscopic AIoT Neural Core (三环逆向旋转陀螺仪 AI 神经核心) ---
    const hubPos: Vec3 = [0, 5.15 + 0.16 * Math.sin(elapsed * 2.8), 0];
    if (spec.actors.aiNeuralHub) {
      drawPrim(this.octaPrim, mat4TRS(hubPos[0], hubPos[1], hubPos[2], elapsed * 1.2, elapsed * 2.4, 0, 0.92, 0.92, 0.92), glowRgb, glowRgb, 1.15);
      drawPrim(this.ringPrim, mat4TRS(hubPos[0], hubPos[1], hubPos[2], elapsed * 1.9, elapsed * 1.1, 0.4, 2.05, 1.0, 2.05), priRgb, glowRgb, 0.95);
      drawPrim(this.ringPrim, mat4TRS(hubPos[0], hubPos[1], hubPos[2], -elapsed * 1.5, 0.8, elapsed * 2.1, 1.62, 1.0, 1.62), secRgb, glowRgb, 0.95);
      drawPrim(this.ringPrim, mat4TRS(hubPos[0], hubPos[1], hubPos[2], 0.6, -elapsed * 2.6, -elapsed * 1.3, 1.22, 1.0, 1.22), accRgb, glowRgb, 0.95);
    }

    gl.bindVertexArray(null);
    gl.flush();

    return { anchors, weldTargets, fanTops, hubPos, iotSources };
  }
}

let sharedGlInstance: SharedSmartAssemblyGL | null = null;
function getSharedGl(): SharedSmartAssemblyGL {
  if (!sharedGlInstance) {
    sharedGlInstance = new SharedSmartAssemblyGL();
  }
  return sharedGlInstance;
}

/**
 * 电影级 60FPS 真 3D 透视 + 体积辉光（Additive Volumetric Glow）+ 战术空间锚点 AIoT 智能装配引擎
 */
export function SmartAssemblyCanvas(props: {
  spec: TransitionAnimationSpec;
  /** 归一化进度 0 ~ 1（默认对应 0 ~ 3.0 秒） */
  progress: number;
  /** 若为系统设置卡片微缩预览则自动平滑循环演示 */
  loopPreview?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const specRef = useRef(props.spec);
  const progressRef = useRef(props.progress);
  const loopRef = useRef(Boolean(props.loopPreview));

  specRef.current = props.spec;
  progressRef.current = props.progress;
  loopRef.current = Boolean(props.loopPreview);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    const startTs = lastTs;
    let fanSpin = 0;
    const sparks: Spark3D[] = [];
    let compiledCustomFn: ((c: CanvasRenderingContext2D, st: Record<string, unknown>) => void) | null = null;
    let compiledCodeCache = "";

    // Pre-seeded radial hyperspace warp stars
    const warpStars = Array.from({ length: 72 }, (_, i) => ({
      ang: (i * 2.399963) % (Math.PI * 2),
      rad: 0.08 + ((i * 0.618034) % 0.92),
      spd: 0.7 + (i % 5) * 0.28,
    }));

    const spawnSparks = (origin: Vec3, color: string, count: number) => {
      for (let i = 0; i < count; i += 1) {
        if (sparks.length > 220) break;
        const a = Math.random() * Math.PI * 2;
        const spd = 2.2 + Math.random() * 5.8;
        const vy = 1.8 + Math.random() * 5.2;
        sparks.push({
          x: origin[0],
          y: origin[1],
          z: origin[2],
          px: origin[0],
          py: origin[1],
          pz: origin[2],
          vx: Math.cos(a) * spd,
          vy,
          vz: Math.sin(a) * spd,
          life: 0,
          maxLife: 0.24 + Math.random() * 0.38,
          color,
        });
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const elapsed = (now - startTs) / 1000;
      const spec = specRef.current;
      const pal = spec.palette;
      const isLoop = loopRef.current;
      const p = isLoop ? 0.18 + 0.76 * (0.5 + 0.5 * Math.sin(elapsed * 1.15 - 0.8)) : clamp01(progressRef.current);

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(150, Math.floor(rect.height));
      const pixelW = Math.floor(w * dpr);
      const pixelH = Math.floor(h * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      fanSpin += dt * (4.5 + 22.0 * easeOutCubic(p));

      // --- 3-Act Cinematic Camera Choreography ---
      const style = spec.cameraStyle || "cinematic-flythrough";
      let camDist = 11.4;
      let camPitch = 0.38;
      let camYaw = -0.65;
      let targetY = 1.65;
      let fovDeg = 50;

      if (isLoop) {
        camYaw = elapsed * 0.48;
        camPitch = 0.34 + 0.08 * Math.sin(elapsed * 0.7);
        camDist = 10.6 + 0.8 * Math.cos(elapsed * 0.6);
        targetY = 1.65;
        fovDeg = 48;
      } else if (style === "orbital-sweep") {
        camYaw = -1.15 + p * 2.35;
        camPitch = 0.42 - 0.1 * Math.sin(p * Math.PI);
        camDist = 12.2 - 3.0 * easeOutCubic(p);
        targetY = 1.6 + 0.4 * p;
      } else if (style === "hyper-dive") {
        camYaw = -0.8 + p * 1.6;
        camPitch = 0.78 - 0.48 * easeOutCubic(p);
        camDist = 18.5 - 14.8 * easeOutCubic(p);
        fovDeg = 48 + 20 * easeInExpo(clamp01((p - 0.72) / 0.28));
      } else {
        // Default 3-Act Blockbuster Flythrough:
        // Act 1 (0..0.28): High orbital dive -> Act 2 (0.28..0.82): Low hero sweep -> Act 3 (0.82..1.0): Neural core punch-in
        const diveT = smoothstep(0.0, 0.28, p);
        const punchT = easeInExpo(clamp01((p - 0.82) / 0.18));
        camYaw = -1.25 + p * 2.45;
        camPitch = 0.68 * (1 - diveT) + 0.29 * diveT + punchT * 0.12;
        camDist = 16.8 * (1 - diveT) + 10.2 * diveT - punchT * 6.8;
        targetY = 1.35 + 0.45 * diveT + punchT * 2.1;
        fovDeg = 48 + 22 * punchT;
      }

      const eye: Vec3 = [
        Math.cos(camPitch) * Math.sin(camYaw) * camDist,
        Math.max(0.8, targetY + Math.sin(camPitch) * camDist),
        Math.cos(camPitch) * Math.cos(camYaw) * camDist,
      ];
      const proj = mat4Perspective((fovDeg * Math.PI) / 180, w / h, 0.25, 140);
      const view = mat4LookAt(eye, [0, targetY, 0]);
      const vp = mat4Mul(proj, view);

      ctx.save();
      ctx.scale(dpr, dpr);

      const glRenderer = getSharedGl();
      const sceneOut = glRenderer.renderScene({
        pixelW,
        pixelH,
        vp,
        eye,
        spec,
        progress: p,
        elapsed,
        fanSpin,
      });

      if (sceneOut) {
        ctx.drawImage(glRenderer.canvas, 0, 0, w, h);
      } else {
        // Clean non-WebGL fallback for headless unit tests
        ctx.fillStyle = pal.bg;
        ctx.fillRect(0, 0, w, h);
      }

      // ================= ADDITIVE VOLUMETRIC POST-FX LAYER =================
      ctx.save();
      ctx.globalCompositeOperation = "lighter";

      // 1. Deep Atmospheric Volumetric Nebula Glow
      const centerScreen = project3D(vp, 0, 1.8, 0, w, h);
      if (centerScreen.visible) {
        const gRad = Math.max(w, h) * 0.44;
        const atmo = ctx.createRadialGradient(centerScreen.sx, centerScreen.sy, 8, centerScreen.sx, centerScreen.sy, gRad);
        atmo.addColorStop(0, hexToRgba(pal.primary, 0.16));
        atmo.addColorStop(0.45, hexToRgba(pal.secondary, 0.07));
        atmo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = atmo;
        ctx.fillRect(0, 0, w, h);
      }

      if (sceneOut) {
        // 2. Plasma Welding Lightning Arcs & 3D Motion-Streaked Sparks
        const wt = sceneOut.weldTargets;
        for (let i = 0; i + 1 < wt.length; i += 2) {
          const wrist = wt[i]!;
          const target = wt[i + 1]!;
          if (p < 0.94) {
            if (Math.random() < (spec.fxIntensity === "standard" ? 0.45 : 0.85)) {
              spawnSparks(target, i % 4 === 0 ? pal.glow : pal.accent, spec.fxIntensity === "standard" ? 1 : 3);
            }
            const pW = project3D(vp, wrist[0], wrist[1], wrist[2], w, h);
            const pT = project3D(vp, target[0], target[1], target[2], w, h);
            if (pW.visible && pT.visible) {
              // Outer plasma halo beam
              ctx.strokeStyle = hexToRgba(pal.glow, 0.55);
              ctx.lineWidth = 5;
              ctx.beginPath();
              ctx.moveTo(pW.sx, pW.sy);
              ctx.lineTo(pT.sx, pT.sy);
              ctx.stroke();

              // Jagged white-hot electric arc
              ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(pW.sx, pW.sy);
              for (let s = 1; s < 5; s += 1) {
                const f = s / 5;
                const jx = (Math.random() - 0.5) * 9;
                const jy = (Math.random() - 0.5) * 9;
                ctx.lineTo(pW.sx + (pT.sx - pW.sx) * f + jx, pW.sy + (pT.sy - pW.sy) * f + jy);
              }
              ctx.lineTo(pT.sx, pT.sy);
              ctx.stroke();

              // Blinding weld point flare
              const flareR = 14 + 6 * Math.sin(elapsed * 32 + i);
              const fg = ctx.createRadialGradient(pT.sx, pT.sy, 1, pT.sx, pT.sy, flareR);
              fg.addColorStop(0, "rgba(255,255,255,0.98)");
              fg.addColorStop(0.35, hexToRgba(pal.glow, 0.75));
              fg.addColorStop(1, "rgba(0,0,0,0)");
              ctx.fillStyle = fg;
              ctx.beginPath();
              ctx.arc(pT.sx, pT.sy, flareR, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        // Update & Render 3D Bouncing Velocity-Streaked Sparks
        ctx.lineCap = "round";
        for (let si = sparks.length - 1; si >= 0; si -= 1) {
          const sp = sparks[si]!;
          sp.life += dt;
          if (sp.life >= sp.maxLife) {
            sparks.splice(si, 1);
            continue;
          }
          sp.px = sp.x;
          sp.py = sp.y;
          sp.pz = sp.z;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.z += sp.vz * dt;
          sp.vy -= 12.5 * dt;
          if (sp.y < 0.04) {
            sp.y = 0.04;
            sp.vy = Math.abs(sp.vy) * 0.48;
            sp.vx *= 0.82;
            sp.vz *= 0.82;
          }
          const a = project3D(vp, sp.px, sp.py, sp.pz, w, h);
          const b = project3D(vp, sp.x, sp.y, sp.z, w, h);
          if (a.visible && b.visible) {
            const alpha = 1 - sp.life / sp.maxLife;
            ctx.strokeStyle = hexToRgba(sp.color, alpha * 0.85);
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();

            ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.95).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(b.sx, b.sy, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3. Double-Helix Rising CFD Airflow Ribbons above Spinning Axial Turbines
        sceneOut.fanTops.slice(0, spec.actors.axialFans).forEach(([fx, fy, fz], idx) => {
          const ribbonCol = idx % 2 === 0 ? pal.glow : pal.accent;
          for (let strand = 0; strand < 2; strand += 1) {
            ctx.strokeStyle = hexToRgba(ribbonCol, 0.36);
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            let started = false;
            for (let k = 0; k <= 14; k += 1) {
              const t = k / 14;
              const ang = t * Math.PI * 3.2 - elapsed * 8.5 + strand * Math.PI + idx;
              const rad = 0.28 + t * 0.38;
              const pt = project3D(vp, fx + Math.cos(ang) * rad, fy + 0.2 + t * 2.1, fz + Math.sin(ang) * rad, w, h);
              if (!pt.visible) continue;
              if (!started) {
                ctx.moveTo(pt.sx, pt.sy);
                started = true;
              } else {
                ctx.lineTo(pt.sx, pt.sy);
              }
            }
            ctx.stroke();
          }
        });

        // 4. Gyroscopic AIoT Neural Core Halo & Bezier Fiber-Optic Telemetry Comets
        if (spec.actors.aiNeuralHub) {
          const hubScreen = project3D(vp, sceneOut.hubPos[0], sceneOut.hubPos[1], sceneOut.hubPos[2], w, h);
          if (hubScreen.visible) {
            const coreGlowR = Math.min(w, h) * 0.16;
            const cg = ctx.createRadialGradient(hubScreen.sx, hubScreen.sy, 2, hubScreen.sx, hubScreen.sy, coreGlowR);
            cg.addColorStop(0, "rgba(255,255,255,0.92)");
            cg.addColorStop(0.22, hexToRgba(pal.glow, 0.68));
            cg.addColorStop(0.55, hexToRgba(pal.primary, 0.24));
            cg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(hubScreen.sx, hubScreen.sy, coreGlowR, 0, Math.PI * 2);
            ctx.fill();

            sceneOut.iotSources.forEach((src3, idx) => {
              const sPt = project3D(vp, src3[0], src3[1], src3[2], w, h);
              if (!sPt.visible) return;
              const ctrlX = (sPt.sx + hubScreen.sx) * 0.5 + Math.sin(idx * 2.1) * 26;
              const ctrlY = Math.min(sPt.sy, hubScreen.sy) - 42;

              ctx.strokeStyle = hexToRgba(pal.primary, 0.2);
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(sPt.sx, sPt.sy);
              ctx.quadraticCurveTo(ctrlX, ctrlY, hubScreen.sx, hubScreen.sy);
              ctx.stroke();

              // High-speed trailing comet along Bezier fiber
              const headT = (elapsed * 1.45 + idx * 0.17) % 1;
              const cometCol = idx % 2 === 0 ? pal.glow : pal.accent;
              ctx.strokeStyle = hexToRgba(cometCol, 0.85);
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              for (let seg = 0; seg <= 6; seg += 1) {
                const tt = Math.max(0, headT - seg * 0.022);
                const inv = 1 - tt;
                const qx = inv * inv * sPt.sx + 2 * inv * tt * ctrlX + tt * tt * hubScreen.sx;
                const qy = inv * inv * sPt.sy + 2 * inv * tt * ctrlY + tt * tt * hubScreen.sy;
                if (seg === 0) ctx.moveTo(qx, qy);
                else ctx.lineTo(qx, qy);
              }
              ctx.stroke();
            });
          }
        }
      }

      // 5. Hyperspace Warp Speed Star-Streaks (Act I Dive & Act III Punch-Through)
      const warpAmt = isLoop
        ? 0.18
        : Math.max(1 - smoothstep(0.0, 0.26, p), smoothstep(0.76, 1.0, p));
      if (warpAmt > 0.02) {
        const cx = w * 0.5;
        const cy = h * 0.48;
        const maxR = Math.hypot(cx, cy);
        for (const st of warpStars) {
          const r0 = ((st.rad + elapsed * st.spd * 0.85) % 1) * maxR;
          const r1 = r0 + (18 + 95 * warpAmt) * st.spd;
          if (r0 < 28) continue;
          ctx.strokeStyle = hexToRgba(pal.glow, 0.48 * warpAmt);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(st.ang) * r0, cy + Math.sin(st.ang) * r0);
          ctx.lineTo(cx + Math.cos(st.ang) * r1, cy + Math.sin(st.ang) * r1);
          ctx.stroke();
        }
      }

      // Final Optical Iris Flash at 92%..100% for seamless GLB reveal
      if (!isLoop && p > 0.88) {
        const flash = smoothstep(0.88, 1.0, p);
        const fg = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
        fg.addColorStop(0, `rgba(255, 255, 255, ${(flash * 0.72).toFixed(3)})`);
        fg.addColorStop(0.45, hexToRgba(pal.glow, flash * 0.45));
        fg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();

      // ================= 3D-ANCHORED TACTICAL CALLOUT PILLS =================
      if (sceneOut && w >= 540 && (!isLoop || w >= 560)) {
        ctx.font = "700 10px -apple-system, BlinkMacSystemFont, 'Segoe UI', monospace";
        sceneOut.anchors.slice(0, 5).forEach((anc) => {
          const pt = project3D(vp, anc.world[0], anc.world[1], anc.world[2], w, h);
          if (!pt.visible || pt.sx < 70 || pt.sx > w - 70 || pt.sy < 65 || pt.sy > h - 95) return;

          const dir = anc.side === "left" ? -1 : 1;
          const elbowX = pt.sx + dir * 22;
          const elbowY = pt.sy - 18;
          const endX = elbowX + dir * 108;

          ctx.strokeStyle = hexToRgba(anc.color, 0.78);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pt.sx, pt.sy);
          ctx.lineTo(elbowX, elbowY);
          ctx.lineTo(endX, elbowY);
          ctx.stroke();

          ctx.fillStyle = anc.color;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, 3, 0, Math.PI * 2);
          ctx.fill();

          const boxX = dir > 0 ? elbowX + 4 : endX;
          ctx.fillStyle = "rgba(4, 10, 24, 0.74)";
          ctx.fillRect(boxX, elbowY - 26, 104, 23);
          ctx.strokeStyle = hexToRgba(anc.color, 0.55);
          ctx.strokeRect(boxX, elbowY - 26, 104, 23);

          ctx.textAlign = "left";
          ctx.fillStyle = anc.color;
          ctx.fillText(anc.tag, boxX + 5, elbowY - 15);
          ctx.fillStyle = "#e2e8f0";
          ctx.fillText(anc.metric, boxX + 5, elbowY - 5);
        });
      }

      // Optional Custom Effect Script Hook
      if (spec.customEffectCode && spec.customEffectCode.trim()) {
        if (compiledCodeCache !== spec.customEffectCode) {
          compiledCodeCache = spec.customEffectCode;
          try {
            compiledCustomFn = new Function("ctx", "state", spec.customEffectCode) as (
              c: CanvasRenderingContext2D,
              st: Record<string, unknown>,
            ) => void;
          } catch {
            compiledCustomFn = null;
          }
        }
        if (compiledCustomFn) {
          try {
            compiledCustomFn(ctx, { width: w, height: h, progress: p, elapsed, palette: pal });
          } catch {
            // Isolate custom script errors
          }
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className={props.className}
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
}
