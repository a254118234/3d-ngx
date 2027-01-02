/* eslint-disable */
// @ts-nocheck
import { deviceStatusBodyTint, deviceStatusLed } from "./device-status-palette";
    function mat4Perspective(fovRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovRad / 2);
      const nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, (2 * far * near) * nf, 0]);
    }
    function mat4LookAt(eye, target, up) {
      let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
      let len = Math.hypot(zx, zy, zz) || 1;
      zx /= len; zy /= len; zz /= len;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      len = Math.hypot(xx, xy, xz) || 1;
      xx /= len; xy /= len; xz /= len;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
      ]);
    }
    function mat4Mul(a, b) {
      const out = new Float32Array(16);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          out[j * 4 + i] = a[0 * 4 + i] * b[j * 4 + 0] + a[1 * 4 + i] * b[j * 4 + 1] + a[2 * 4 + i] * b[j * 4 + 2] + a[3 * 4 + i] * b[j * 4 + 3];
        }
      }
      return out;
    }
    function projectPoint(mvp, x, y, z, w, h) {
      const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
      const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
      const cz = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
      const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
      if (cw <= 0.1) return null;
      return { sx: (cx / cw * 0.5 + 0.5) * w, sy: (1.0 - (cy / cw * 0.5 + 0.5)) * h, depth: cz / cw, w: cw };
    }

    const CANVAS_ENV_THEMES = {
      "industrial-dark": {
        label: "⚙ 画布：工业写实(深)",
        shortName: "工业写实(深)",
        zenith: [0.043, 0.090, 0.157],  // 150 `THEMES.dark`: #0B1728
        horizon: [0.043, 0.090, 0.157],
        nadir: [0.043, 0.090, 0.157],
        glow: [0.22, 0.42, 0.62],
        nebula: [0.08, 0.16, 0.28],
        gridMinor: [0.133, 0.204, 0.302], // #22344D
        gridMajor: [0.231, 0.353, 0.502], // #3B5A80
        ring: [0.133, 0.827, 0.933],      // #22D3EE
        shadowTint: [0.024, 0.052, 0.095],
        hemiSky: [1.0, 1.0, 1.0],
        hemiGround: [0.541, 0.588, 0.627], // 0x8A96A0
        sunColor: [1.0, 1.0, 1.0],
        sunDir: [-0.38, 0.76, 0.51],
        starAmt: 0.0,
        singleGrid: 0.35,
        flatBg: true,
      },
      "industrial-light": {
        label: "🏗 画布：工业写实(浅)",
        shortName: "工业写实(浅)",
        zenith: [0.933, 0.949, 0.969],  // 150 `THEMES.light`: #EEF2F7
        horizon: [0.933, 0.949, 0.969],
        nadir: [0.933, 0.949, 0.969],
        glow: [0.96, 0.98, 1.0],
        nebula: [0.933, 0.949, 0.969],
        gridMinor: [0.702, 0.753, 0.820], // #B3C0D1
        gridMajor: [0.498, 0.576, 0.678], // #7F93AD
        ring: [0.184, 0.498, 0.651],      // #2F7FA6
        shadowTint: [0.76, 0.80, 0.86],
        hemiSky: [1.0, 1.0, 1.0],
        hemiGround: [0.541, 0.588, 0.627],
        sunColor: [1.0, 1.0, 1.0],
        sunDir: [-0.38, 0.76, 0.51],
        starAmt: 0.0,
        singleGrid: 0.60,
        flatBg: true,
      },
      blueprint: {
        label: "🌌 画布：星穹蓝图",
        shortName: "星穹蓝图",
        zenith: [0.014, 0.038, 0.095],
        horizon: [0.065, 0.215, 0.395],
        nadir: [0.012, 0.028, 0.062],
        glow: [0.22, 0.72, 0.98],
        nebula: [0.16, 0.38, 0.86],
        gridMinor: [0.15, 0.54, 0.86],
        gridMajor: [0.26, 0.78, 0.99],
        ring: [0.24, 0.76, 0.99],
        shadowTint: [0.006, 0.015, 0.036],
        hemiSky: [0.68, 0.76, 0.88],
        hemiGround: [0.28, 0.32, 0.40],
        sunColor: [1.0, 0.98, 0.94],
        sunDir: [0.52, 0.62, -0.58],
        starAmt: 0.85,
        singleGrid: 0.0,
      },
      dawn: {
        label: "🌅 画布：晨曦天际",
        shortName: "晨曦天际",
        zenith: [0.048, 0.125, 0.245],
        horizon: [0.185, 0.355, 0.505],
        nadir: [0.032, 0.068, 0.125],
        glow: [0.98, 0.64, 0.24],
        nebula: [0.88, 0.42, 0.36],
        gridMinor: [0.24, 0.54, 0.72],
        gridMajor: [0.96, 0.69, 0.29],
        ring: [0.96, 0.72, 0.32],
        shadowTint: [0.016, 0.028, 0.052],
        hemiSky: [0.76, 0.78, 0.84],
        hemiGround: [0.33, 0.32, 0.36],
        sunColor: [1.0, 0.90, 0.76],
        sunDir: [0.64, 0.35, -0.68],
        starAmt: 0.28,
        singleGrid: 0.0,
      },
      aurora: {
        label: "✨ 画布：极光深空",
        shortName: "极光深空",
        zenith: [0.012, 0.026, 0.068],
        horizon: [0.045, 0.235, 0.255],
        nadir: [0.010, 0.020, 0.045],
        glow: [0.12, 0.86, 0.68],
        nebula: [0.44, 0.28, 0.92],
        gridMinor: [0.08, 0.55, 0.52],
        gridMajor: [0.18, 0.88, 0.72],
        ring: [0.24, 0.92, 0.76],
        shadowTint: [0.005, 0.014, 0.026],
        hemiSky: [0.58, 0.78, 0.80],
        hemiGround: [0.24, 0.30, 0.36],
        sunColor: [0.94, 0.98, 1.0],
        sunDir: [-0.48, 0.52, -0.70],
        starAmt: 1.0,
        singleGrid: 0.0,
      },
      studio: {
        label: "🏛 画布：冰川展厅",
        shortName: "冰川展厅",
        zenith: [0.115, 0.175, 0.265],
        horizon: [0.235, 0.335, 0.455],
        nadir: [0.078, 0.122, 0.190],
        glow: [0.62, 0.82, 0.98],
        nebula: [0.38, 0.52, 0.68],
        gridMinor: [0.38, 0.54, 0.70],
        gridMajor: [0.70, 0.85, 0.98],
        ring: [0.68, 0.84, 0.98],
        shadowTint: [0.036, 0.058, 0.098],
        hemiSky: [0.80, 0.85, 0.92],
        hemiGround: [0.38, 0.43, 0.50],
        sunColor: [1.0, 0.99, 0.98],
        sunDir: [0.42, 0.62, -0.66],
        starAmt: 0.0,
        singleGrid: 0.0,
      },
    };

    class WebGLGlbRenderer {
      constructor(gl, canvas, hostState = null) {
        this.gl = gl; this.canvas = canvas;
        this.hostState = hostState || {
          _selectedNodeKey: null,
          bloomEnabled: true,
          boundaryGlowLevel: "strong",
          cam: { yaw: 0.48, pitch: 0.42, dist: 6.9, tx: 0, ty: 0, tz: 0 },
          floorPanelState: null,
          hiddenPipeMedia: new Set(),
          renderTier: "high",
          runtimeCtx: null,
          telemetry: {},
          resolveDeviceVisualState: () => ({ isFault: false, isAlarm: false, isMaint: false, isRun: true, statusKey: "running", faultCode: "" }),
          resolveEffectiveBuildingMeta: (b) => b,
          roleDevices: () => [],
        };
        this.lruCache = new Map(); this.activeKey = null; this.maxLru = 3;
        this._initShaders();
      }
      _initShaders() {
        const gl = this.gl; if (!gl) return;
        const compile = (t, s) => {
          const sh = gl.createShader(t);
          gl.shaderSource(sh, s);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
            console.warn("WebGL2 shader compile warning:", gl.getShaderInfoLog(sh));
          }
          return sh;
        };

        // 0) Real-Time 2048x2048 Directional Sun/Moon Shadow Map FBO & Depth Program
        this.shadowSize = 2048;
        this.shadowTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.shadowFbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          gl.deleteFramebuffer(this.shadowFbo);
          this.shadowFbo = null;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);

        const shadVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec3 aPos;
          uniform mat4 uShadMvp;
          uniform mat4 uShadModel;
          out vec3 vShadWorld;
          void main() {
            vec4 wp = uShadModel * vec4(aPos, 1.0);
            vShadWorld = wp.xyz;
            gl_Position = uShadMvp * vec4(aPos, 1.0);
          }`;
        const shadFs = `#version 300 es
          precision highp float;
          in vec3 vShadWorld;
          uniform vec3 uShadNormCenter;
          uniform float uShadNormScale;
          uniform float uShadRoofMaskOn;
          uniform float uShadRoofMaskY;
          uniform vec4 uShadRoofMaskR0;
          uniform vec4 uShadRoofMaskR1;
          void main() {
            if (uShadRoofMaskOn > 0.5) {
              vec3 rp = vShadWorld / max(uShadNormScale, 1e-5) + uShadNormCenter;
              if (rp.y > uShadRoofMaskY) {
                bool r0 = rp.x > uShadRoofMaskR0.x && rp.x < uShadRoofMaskR0.y && rp.z > uShadRoofMaskR0.z && rp.z < uShadRoofMaskR0.w;
                bool r1 = rp.x > uShadRoofMaskR1.x && rp.x < uShadRoofMaskR1.y && rp.z > uShadRoofMaskR1.z && rp.z < uShadRoofMaskR1.w;
                if (r0 || r1) discard;
              }
            }
          }`;
        const shadowProg = gl.createProgram();
        gl.attachShader(shadowProg, compile(gl.VERTEX_SHADER, shadVs));
        gl.attachShader(shadowProg, compile(gl.FRAGMENT_SHADER, shadFs));
        gl.linkProgram(shadowProg);
        this.shadowProg = shadowProg;
        this.uShadMvp = gl.getUniformLocation(shadowProg, "uShadMvp");
        this.uShadModel = gl.getUniformLocation(shadowProg, "uShadModel");
        this.uShadNormCenter = gl.getUniformLocation(shadowProg, "uShadNormCenter");
        this.uShadNormScale = gl.getUniformLocation(shadowProg, "uShadNormScale");
        this.uShadRoofMaskOn = gl.getUniformLocation(shadowProg, "uShadRoofMaskOn");
        this.uShadRoofMaskY = gl.getUniformLocation(shadowProg, "uShadRoofMaskY");
        this.uShadRoofMaskR0 = gl.getUniformLocation(shadowProg, "uShadRoofMaskR0");
        this.uShadRoofMaskR1 = gl.getUniformLocation(shadowProg, "uShadRoofMaskR1");

        // 1) Unified Main PBR + PCF Shadow + Multi-km Terrain/City/Weather + Pipe-Flow Program
        const vs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec3 aPos;
          layout(location = 1) in vec3 aNorm;
          layout(location = 2) in vec2 aUv;
          layout(location = 3) in vec4 aPipeArcAxis;
          layout(location = 4) in vec3 aPipeTan;
          uniform mat4 uMvp;
          uniform mat4 uModel;
          uniform mat4 uView;
          uniform mat4 uLightVp;
          uniform float uMatKind;
          uniform float uTime;
          uniform float uWindAmt;
          out vec3 vNorm;
          out vec2 vUv;
          out vec3 vWorldPos;
          out float vViewNormZ;
          out vec4 vShadowCoord;
          out float vPipeArc;
          out vec3 vPipePosV;
          out vec3 vPipeAxisV;
          out vec3 vPipeTanV;
          void main() {
            vec3 posLocal = aPos;
            if (uMatKind > 3.5 && uMatKind < 4.5) {
              float sw = smoothstep(1.2, 5.2, aPos.y) * (0.04 + uWindAmt * 0.24);
              float ph = uTime * (1.15 + uWindAmt * 2.35) + aPos.x * 0.41 + aPos.z * 0.29 + aUv.x * 1.7;
              posLocal += vec3(sin(ph) * sw, cos(ph * 1.5) * sw * 0.20, cos(ph * 0.83) * sw * 0.78);
            }
            vec4 wp = uModel * vec4(posLocal, 1.0);
            vWorldPos = wp.xyz;
            vec3 wn = normalize(mat3(uModel) * aNorm);
            vNorm = wn;
            mat4 mv = uView * uModel;
            vViewNormZ = normalize(mat3(uView) * wn).z;
            vUv = aUv;
            vShadowCoord = uLightVp * wp;
            vPipeArc = aPipeArcAxis.x;
            vPipePosV = (mv * vec4(posLocal, 1.0)).xyz;
            vPipeAxisV = (mv * vec4(aPipeArcAxis.yzw, 1.0)).xyz;
            vec3 rawTanV = mat3(mv) * aPipeTan;
            vPipeTanV = length(rawTanV) > 1e-6 ? normalize(rawTanV) : vec3(0.0, 0.0, 1.0);
            gl_Position = uMvp * vec4(posLocal, 1.0);
          }`;
        const fs = `#version 300 es
          precision highp float;
          in vec3 vNorm;
          in vec2 vUv;
          in vec3 vWorldPos;
          in float vViewNormZ;
          in vec4 vShadowCoord;
          in float vPipeArc;
          in vec3 vPipePosV;
          in vec3 vPipeAxisV;
          in vec3 vPipeTanV;
          uniform vec4 uBaseColor;
          uniform vec3 uEmissive;
          uniform sampler2D uTex;
          uniform float uHasTex;
          uniform vec3 uEyePos;
          uniform float uRoughness;
          uniform float uMetallic;
          uniform float uTime;
          uniform float uFlowMode;
          uniform float uPipeLen;
          uniform float uFlowPhase;
          uniform float uPipeLook;
          uniform float uHasPipeArc;
          uniform float uPipePeriod;
          uniform vec4 uPipeChev;
          uniform vec3 uHemiSky;
          uniform vec3 uHemiGround;
          uniform float uHemiIntensity;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uSunIntensity;
          uniform vec3 uMoonDir;
          uniform float uMoonIntensity;
          uniform float uPhysMode;
          uniform float uExposure;
          uniform float uSaturation;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uBldFog;
          uniform float uWetness;
          uniform float uSnowCover;
          uniform float uWindowLit;
          uniform float uNightLit;
          uniform float uWindAmt;
          uniform vec3 uGrassColor;
          uniform vec3 uFoliageColor;
          uniform vec3 uSkyRefl;
          uniform float uWinRate;
          uniform float uMatKind;
          uniform float uIsOuter;
          uniform float uOuterDim;
          uniform float uIsGrass;
          uniform vec3 uNormCenter;
          uniform float uNormScale;
          uniform vec3 uUrbanGrid;
          uniform vec4 uGroundMask;
          uniform float uRoofMaskOn;
          uniform float uRoofMaskY;
          uniform vec4 uRoofMaskR0;
          uniform vec4 uRoofMaskR1;
          uniform sampler2D uShadowMap;
          uniform float uShadowOn;
          out vec4 outColor;

          float h21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),
              mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }
          float puddleField(vec2 xz, float wet) {
            if (wet < 0.02) return 0.0;
            float n = 0.64 * vnoise(xz * 0.052) + 0.36 * vnoise(xz * 0.145 + vec2(17.3, 9.1));
            return smoothstep(0.67 - wet * 0.22, 0.77 - wet * 0.14, n) * clamp(wet * 1.25, 0.0, 1.0);
          }
          vec3 acesFilm(vec3 x) {
            return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
          }
          vec3 sampleStudioRoomEnv(vec3 R) {
            float ceilStrip = smoothstep(0.28, 0.88, R.y) * (0.68 + 0.32 * cos(R.x * 4.2) * cos(R.z * 2.6));
            float sideBox = (1.0 - abs(R.y)) * (0.38 + 0.24 * abs(R.x) + 0.18 * abs(R.z));
            float floorBounce = smoothstep(-0.15, -0.85, R.y) * 0.16;
            return (vec3(0.12) + vec3(0.92, 0.93, 0.95) * ceilStrip * 0.82 + vec3(0.46, 0.48, 0.50) * sideBox * 0.54 + vec3(0.22, 0.23, 0.25) * floorBounce) * 0.82;
          }
          float sampleShadowPCF(vec4 sc, float ndl) {
            vec3 proj = sc.xyz / max(sc.w, 1e-5) * 0.5 + 0.5;
            if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z <= 0.0 || proj.z >= 0.999) {
              return 1.0;
            }
            float bias = max(0.0019 * (1.0 - ndl), 0.00065);
            float texel = 1.0 / 2048.0;
            float sum = 0.0;
            for (int dx = -1; dx <= 1; dx++) {
              for (int dy = -1; dy <= 1; dy++) {
                float d = texture(uShadowMap, proj.xy + vec2(float(dx), float(dy)) * texel).r;
                sum += (proj.z - bias <= d) ? 1.0 : 0.0;
              }
            }
            return sum / 9.0;
          }

          void main() {
            float invScale = 1.0 / max(uNormScale, 1e-5);
            vec3 rawPos = vWorldPos * invScale + uNormCenter;
            vec3 rawEye = uEyePos * invScale + uNormCenter;
            if (uRoofMaskOn > 0.5 && rawPos.y > uRoofMaskY) {
              bool inR0 = rawPos.x > uRoofMaskR0.x && rawPos.x < uRoofMaskR0.y && rawPos.z > uRoofMaskR0.z && rawPos.z < uRoofMaskR0.w;
              bool inR1 = rawPos.x > uRoofMaskR1.x && rawPos.x < uRoofMaskR1.y && rawPos.z > uRoofMaskR1.z && rawPos.z < uRoofMaskR1.w;
              if (inR0 || inR1) discard;
            }
            if (uPipeLook > 1.5 && vViewNormZ > 0.06) {
              discard;
            }
            vec3 n = normalize(vNorm);
            if (!gl_FrontFacing && uPipeLook > 1.5) n = -n;
            vec3 V = normalize(uEyePos - vWorldPos);
            vec3 texCol = uHasTex > 0.5 ? texture(uTex, vUv).rgb : vec3(1.0);
            vec3 albedo = uBaseColor.rgb * texCol;
            float rough = uRoughness;
            vec3 extraEmis = vec3(0.0);
            float reflMix = 0.0;

            if (uMatKind > 0.5 && uMatKind < 1.5) {
              // 1: Hospital Paired Room Windows (glass-lit) + 1F Warm Lobby + Sky Fresnel
              rough = 0.10;
              float fres = pow(1.0 - max(dot(n, V), 0.0), 3.2);
              reflMix = 0.46 * fres + 0.08;
              if (uWindowLit > 0.02 && rawPos.y > 0.35) {
                float along = abs(n.x) > abs(n.z) ? rawPos.z : rawPos.x;
                float fy = fract(rawPos.y / 3.85);
                float paneU = fract(along / 3.2);
                bool inPane = (fy > 0.14 && fy < 0.86 && paneU > 0.08 && paneU < 0.92);
                if (inPane) {
                  bool isLobby = rawPos.y < 4.35;
                  vec2 rPair = floor(vec2(along / 6.4, rawPos.y / 3.85));
                  float rh = h21(rPair + floor(rawPos.xz * 0.02));
                  if (isLobby || rh < uWinRate) {
                    vec3 kelvinTint = mix(vec3(1.0, 0.80, 0.50), vec3(0.90, 0.95, 1.0), step(0.74, fract(rh * 17.3)));
                    float bright = isLobby ? 1.12 : (0.62 + 0.42 * fract(rh * 29.1));
                    extraEmis += kelvinTint * uWindowLit * bright * 0.95;
                    reflMix *= 0.25;
                  }
                }
              }
            } else if (uMatKind > 1.5 && uMatKind < 2.5) {
              // 2: Xuefu Park Dual Lakes Animated Water
              float wspd = 1.0 + uWindAmt * 1.9;
              float w1 = sin(rawPos.x * 0.34 + uTime * 1.15 * wspd) * cos(rawPos.z * 0.29 - uTime * 0.90 * wspd);
              float w2 = sin((rawPos.x * 0.8 - rawPos.z * 0.7) * 0.62 - uTime * 1.65 * wspd);
              n = normalize(vec3(w1 * 0.055 + w2 * 0.032, 1.0, w1 * 0.048 - w2 * 0.036));
              rough = 0.05;
              float fres = pow(1.0 - max(dot(n, V), 0.0), 3.6);
              reflMix = clamp(0.24 + fres * 0.68, 0.0, 0.90) * (1.0 - uSnowCover * 0.55);
              albedo = mix(albedo, vec3(0.76, 0.85, 0.93), uSnowCover * 0.62);
            } else if (uMatKind > 2.5 && uMatKind < 3.5) {
              // 3: Multi-Strip 3km Arterial Asphalt Roads + Lane Markings + Puddles + 32m Lamp Pools
              float grain = 0.92 + 0.16 * vnoise(rawPos.xz * 0.42);
              albedo *= grain;
              float lanes = max(2.0, floor(uWinRate + 0.5));
              float edgeLine = (1.0 - smoothstep(0.018, 0.032, vUv.x)) + smoothstep(0.968, 0.982, vUv.x);
              float laneCoord = vUv.x * lanes;
              float splitDist = abs(fract(laneCoord + 0.5) - 0.5);
              float interiorMask = step(0.14, vUv.x) * (1.0 - step(0.86, vUv.x));
              float dash = step(0.46, fract(vUv.y / 14.0));
              float dashLine = (1.0 - smoothstep(0.016, 0.032, splitDist)) * interiorMask * dash;
              float markAmt = clamp(edgeLine * 0.65 + dashLine * 0.82, 0.0, 1.0);
              albedo = mix(albedo, vec3(0.80, 0.81, 0.78), markAmt * 0.78);
              float pud = puddleField(rawPos.xz, uWetness);
              albedo *= (1.0 - 0.34 * uWetness - 0.18 * pud);
              rough = mix(rough, 0.06, clamp(uWetness * 0.65 + pud * 0.55, 0.0, 0.95));
              reflMix = pud * 0.58 + uWetness * 0.14;
              if (uNightLit > 0.02) {
                float lampWave = pow(0.5 + 0.5 * cos(vUv.y * 0.175), 3.0);
                float distFade = exp(-length(rawPos.xz) * 0.00085);
                extraEmis += vec3(1.0, 0.72, 0.38) * (uNightLit * lampWave * distFade * 0.16);
              }
            } else if (uMatKind > 3.5 && uMatKind < 4.5) {
              // 4: Multi-Crown Broadleaf & Conifer Foliage
              float seedTint = 0.84 + 0.32 * fract(vUv.x * 0.3183);
              albedo = uFoliageColor * seedTint * mix(0.74, 1.18, clamp(n.y * 0.5 + 0.5, 0.0, 1.0));
              rough = 0.88;
            } else if (uMatKind > 4.5 && uMatKind < 5.5) {
              // 5: 150 gt-ground-v3 16 km x 16 km Basin Ground Canvas Texture (Site Mask + 160m Streets/Sidewalks/Pocket Parks + Rural Farmland)
              vec2 pXZ = rawPos.xz;
              float rDist = length(pXZ);
              float urbanT = 1.0 - smoothstep(900.0, 2600.0, rDist);
              float inMask = step(uGroundMask.x, pXZ.x) * step(pXZ.x, uGroundMask.y) * step(uGroundMask.z, pXZ.y) * step(pXZ.y, uGroundMask.w);
              float gStep = max(40.0, uUrbanGrid.z);
              vec2 blk = (pXZ - uUrbanGrid.xy) / gStep;
              vec2 gMeters = abs(fract(blk + 0.5) - 0.5) * gStep;
              float gm = min(gMeters.x, gMeters.y);
              float road = (1.0 - smoothstep(4.5, 5.5, gm)) * (1.0 - inMask) * (urbanT * 0.90 + 0.10);
              float walk = (1.0 - smoothstep(7.5, 9.0, gm)) * (1.0 - road) * (1.0 - inMask);
              float patchN = vnoise(pXZ / 90.0) * 0.60 + vnoise(pXZ / 23.0) * 0.40;
              vec3 fieldCol = mix(uGrassColor * 0.85, uGrassColor * vec3(1.12, 1.0, 0.76), patchN);
              vec3 blockCol = mix(vec3(0.30, 0.30, 0.29), vec3(0.41, 0.40, 0.37), vnoise(floor(blk) * 3.1));
              float pocketPark = max(step(0.62, h21(floor(blk))), (1.0 - step(300.0, length((floor(blk) + 0.5) * gStep))) * step(0.5, fract((floor(blk.x) + floor(blk.y)) * 0.5)));
              blockCol = mix(blockCol, uGrassColor * mix(0.80, 1.0, vnoise(pXZ / 9.0)), pocketPark);
              blockCol = mix(blockCol, mix(vec3(0.46, 0.45, 0.42), uGrassColor * 0.88, step(0.52, vnoise(pXZ / 14.0))), inMask);
              vec3 gndCol = mix(fieldCol, blockCol, urbanT);
              gndCol = mix(gndCol, vec3(0.52, 0.51, 0.48), walk * urbanT);
              gndCol = mix(gndCol, vec3(0.13, 0.14, 0.15), road);
              float cLane = step(gm, 0.20) * road * step(0.5, fract((pXZ.x + pXZ.y) / 9.0));
              gndCol = mix(gndCol, vec3(0.74, 0.73, 0.68), cLane * 0.58);
              float pud = puddleField(pXZ, uWetness) * smoothstep(1400.0, 350.0, rDist) * (1.0 - pocketPark * (1.0 - road));
              albedo = gndCol * (1.0 - 0.26 * uWetness - 0.14 * pud);
              rough = mix(0.94, 0.08, pud * 0.85);
              reflMix = pud * 0.48;
              if (uNightLit > 0.02) {
                float lampD = length(abs(fract(pXZ / 32.0 + 0.5) - 0.5) * 32.0);
                float pool = (1.0 - smoothstep(1.2, 6.5, lampD)) * max(road, walk) * urbanT;
                extraEmis += vec3(1.0, 0.72, 0.42) * pool * uNightLit * (0.07 + 0.07 * uWetness);
              }
            } else if (uMatKind > 5.5 && uMatKind < 6.5) {
              // 6: 8~12 km Taiyuan West & East Mountain Horizon Ring (580~720m West, 320~400m East + Snow-Line)
              float ridgeT = clamp(vUv.x, 0.0, 1.0);
              float strata = vnoise(rawPos.xz * 0.0014 + vec2(rawPos.y * 0.006));
              float gully = vnoise(rawPos.xz * 0.0042 - vec2(rawPos.y * 0.011));
              vec3 footCol = mix(uGrassColor * 0.52, vec3(0.30, 0.33, 0.29), 0.55);
              vec3 rockCol = mix(vec3(0.34, 0.35, 0.38), vec3(0.46, 0.44, 0.41), strata);
              albedo = mix(footCol, rockCol, smoothstep(0.12, 0.72, ridgeT)) * (0.84 + 0.28 * gully);
              vec2 radDir = normalize(rawPos.xz + vec2(1e-4));
              n = normalize(vec3(-radDir.x * 0.42 + (gully - 0.5) * 0.28, 0.86, -radDir.y * 0.42 + (strata - 0.5) * 0.28));
              float mtnSnow = smoothstep(160.0, 560.0, rawPos.y) * clamp(0.16 + uSnowCover * 0.95 + gully * 0.18, 0.0, 1.0);
              albedo = mix(albedo, vec3(0.90, 0.93, 0.97), mtnSnow);
              rough = 0.96;
            } else if (uMatKind > 6.5 && uMatKind < 7.5) {
              // 7: Surrounding Residential + Street-Front + Multi-km Urban Blocks (or Parked Car Bodies when uWinRate < 0)
              if (uWinRate < -0.5) {
                float cid = mod(floor(vUv.x + 0.5), 6.0);
                vec3 cPal = cid < 0.5 ? vec3(0.86, 0.88, 0.90)
                  : cid < 1.5 ? vec3(0.20, 0.23, 0.27)
                  : cid < 2.5 ? vec3(0.62, 0.66, 0.70)
                  : cid < 3.5 ? vec3(0.16, 0.28, 0.46)
                  : cid < 4.5 ? vec3(0.52, 0.16, 0.18)
                  : vec3(0.72, 0.68, 0.58);
                albedo = cPal;
                rough = 0.24;
                reflMix = 0.18;
              } else {
                float bid = floor(vUv.x + 0.5);
                float pid = mod(bid, 5.0);
                vec3 bPal = pid < 0.5 ? vec3(0.66, 0.60, 0.53)
                  : pid < 1.5 ? vec3(0.52, 0.56, 0.61)
                  : pid < 2.5 ? vec3(0.63, 0.53, 0.47)
                  : pid < 3.5 ? vec3(0.70, 0.71, 0.70)
                  : vec3(0.46, 0.49, 0.53);
                if (n.y > 0.72) {
                  albedo = bPal * 0.62;
                  rough = 0.90;
                } else {
                  float along = abs(n.x) > abs(n.z) ? rawPos.z : rawPos.x;
                  float fy = fract(rawPos.y / 3.3);
                  float fx = fract(along / 2.9);
                  bool winSlot = (fy > 0.24 && fy < 0.78 && fx > 0.18 && fx < 0.82 && rawPos.y > 2.2);
                  albedo = winSlot ? (bPal * 0.44) : (bPal * (0.94 + 0.08 * step(0.5, fy)));
                  rough = winSlot ? 0.28 : 0.82;
                  if (winSlot && uWindowLit > 0.02) {
                    vec2 wc = floor(vec2(along / 2.9, rawPos.y / 3.3));
                    float wh = h21(wc + vec2(bid * 3.7, bid * 1.9));
                    float occ = 0.26 + 0.18 * fract(bid * 0.27);
                    if (wh < occ) {
                      float dAtten = exp(-length(rawPos.xz) * 0.00105);
                      vec3 warm2850 = mix(vec3(1.0, 0.73, 0.40), vec3(1.0, 0.84, 0.60), fract(wh * 13.1));
                      extraEmis += warm2850 * (uWindowLit * dAtten * (0.42 + 0.36 * fract(wh * 23.7)));
                    }
                  }
                }
              }
            } else if (uMatKind > 7.5 && uMatKind < 8.5) {
              // 8: Hospital Satin Fluorocarbon Aluminum Curtain Wall (0.6m x 1.5m Panel Seams)
              float along = abs(n.x) > abs(n.z) ? rawPos.z : rawPos.x;
              float gx = abs(fract(along / 1.5) - 0.5);
              float gy = abs(fract(rawPos.y / 0.6) - 0.5);
              float seam = (1.0 - smoothstep(0.47, 0.495, max(gx, gy)));
              albedo *= mix(0.94, 1.02, seam);
              reflMix = 0.05;
            } else if (uMatKind > 8.5 && uMatKind < 9.5) {
              // 9: Campus Paving, Lawns, Sidewalks & Bike Lanes + Meter-Scale Rain Puddles + Night Campus Wash
              if (uIsGrass > 0.5) {
                float gw = vnoise(rawPos.xz * 0.16 + vec2(uTime * (0.22 + uWindAmt * 0.75), 0.0));
                float gust = smoothstep(0.28, 0.88, uWindAmt);
                float wWave = sin(dot(rawPos.xz, vec2(0.32, 0.21)) - uTime * (2.2 + uWindAmt * 3.0) + vnoise(rawPos.xz * 0.15) * 4.0);
                albedo = uGrassColor * (0.86 + 0.26 * gw) * (1.0 + gust * (0.12 * wWave - 0.02));
              } else {
                float pg = vnoise(rawPos.xz * 0.65);
                albedo *= (0.94 + 0.12 * pg);
              }
              float pud = uIsGrass > 0.5 ? 0.0 : puddleField(rawPos.xz, uWetness);
              albedo *= (1.0 - 0.28 * uWetness - 0.15 * pud);
              rough = mix(rough, 0.06, pud * 0.88 + uWetness * 0.25);
              reflMix = pud * 0.62;
              if (uNightLit > 0.02 && uIsOuter < 0.5) {
                float plazaGlow = exp(-length(rawPos.xz) * 0.0085);
                extraEmis += vec3(1.0, 0.80, 0.52) * (uNightLit * plazaGlow * 0.11);
              }
            } else if (uPhysMode > 0.5) {
              float lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
              if (lum < 0.015) albedo += vec3(0.020);
            }

            if (uSnowCover > 0.01 && (uMatKind < 1.5 || (uMatKind > 3.5 && uMatKind < 5.5) || uMatKind > 6.5)) {
              float nyThr = (uMatKind > 3.5 && uMatKind < 4.5) ? 0.22 : 0.52;
              float snowMask = uSnowCover * smoothstep(nyThr, 0.86, n.y);
              albedo = mix(albedo, vec3(0.92, 0.95, 0.98), snowMask * 0.84);
              rough = mix(rough, 0.82, snowMask * 0.65);
            }

            if (reflMix > 0.005) {
              albedo = mix(albedo, uSkyRefl, clamp(reflMix, 0.0, 0.88));
            }

            vec3 sDir = normalize(uSunDir);
            vec3 mDir = normalize(uMoonDir);
            float dSun = max(dot(n, sDir), 0.0);
            float dMoon = max(dot(n, mDir), 0.0);
            vec3 hemi = mix(uHemiGround, uHemiSky, n.y * 0.5 + 0.5);
            float ao = mix(0.84, 1.0, smoothstep(-0.35, 0.45, vWorldPos.y));

            vec3 lit;
            vec3 emis;
            float outAlpha = uBaseColor.a;

            if (uPhysMode > 0.5) {
              float shininess = mix(128.0, 10.0, clamp(rough, 0.04, 1.0));
              vec3 H = normalize((uSunIntensity >= uMoonIntensity ? sDir : mDir) + V);
              float spec = pow(max(dot(n, H), 0.0), shininess) * (1.0 - clamp(rough, 0.0, 0.96)) * 0.55;
              float actNdl = uSunIntensity > 0.04 ? dSun : dMoon;
              float shad = (uShadowOn > 0.5 && (uMatKind < 5.5 || uMatKind > 6.5)) ? sampleShadowPCF(vShadowCoord, actNdl) : 1.0;
              vec3 ambTerm = albedo * hemi * uHemiIntensity * ao;
              vec3 sunTerm = (albedo * dSun + vec3(spec)) * uSunColor * uSunIntensity * shad;
              vec3 moonCol = vec3(0.56, 0.68, 0.92);
              vec3 moonTerm = (albedo * dMoon + vec3(spec * 0.35)) * moonCol * uMoonIntensity * shad;
              lit = (ambTerm + sunTerm + moonTerm) * (uIsOuter > 0.5 ? uOuterDim : 1.0);
              emis = uEmissive + extraEmis;
            } else {
              // 150 scene.js + loader.js Underground Plant Linear PBR Sheen (glTF baseColorFactor & _hexToLinearRgb01 are already Linear RGB)
              vec3 linTex = uHasTex > 0.5 ? pow(max(texCol, vec3(0.0)), vec3(2.2)) : vec3(1.0);
              vec3 linAlb = max(uBaseColor.rgb * linTex, vec3(0.0));
              float lumL = dot(linAlb, vec3(0.2126, 0.7152, 0.0722));
              if (uHasTex < 0.5) {
                if (lumL < 0.012) {
                  float kLift = lumL > 0.0001 ? min(0.012 / lumL, 2.0) : 1.0;
                  linAlb = max(linAlb * kLift, vec3(0.009));
                } else if (lumL > 0.55) {
                  linAlb *= 0.90;
                }
              }
              float metal = clamp(uMetallic, 0.0, 1.0);
              float rPbr = metal > 0.5 ? max(0.22, rough * 0.90) : clamp(rough, 0.14, 0.92);
              float NoV = max(dot(n, V), 0.0);
              vec3 F0 = mix(vec3(0.04), linAlb, metal);
              vec3 F = F0 + (max(vec3(1.0 - rPbr), F0) - F0) * pow(1.0 - NoV, 5.0);
              vec3 kd = (vec3(1.0) - F) * (1.0 - metal * 0.88);

              vec3 keyDir = normalize(sDir);
              vec3 fillDir = normalize(vec3(-keyDir.x * 0.65, 0.45, -keyDir.z * 0.65));
              float NoL = max(dot(n, keyDir), 0.0);
              float NoFill = max(dot(n, fillDir), 0.0);
              vec3 linHemi = mix(pow(max(uHemiGround, vec3(0.0)), vec3(2.2)), pow(max(uHemiSky, vec3(0.0)), vec3(2.2)), n.y * 0.5 + 0.5);
              // 机房模式也接收主光阴影：设备落地有影子，不再像贴在地上
              float keyShad = uShadowOn > 0.5 ? mix(0.22, 1.0, sampleShadowPCF(vShadowCoord, NoL)) : 1.0;
              vec3 diffIrr = linHemi * 0.56 + uSunColor * (NoL * 1.24 * keyShad + NoFill * 0.16);

              vec3 Hk = normalize(keyDir + V);
              vec3 Hf = normalize(fillDir + V);
              float specPow = mix(160.0, 11.0, rPbr * rPbr);
              float specNorm = (specPow + 6.0) / 25.1327;
              float specKey = pow(max(dot(n, Hk), 0.0), specPow) * specNorm * NoL * 0.42 * keyShad;
              float specFill = pow(max(dot(n, Hf), 0.0), max(8.0, specPow * 0.45)) * 0.08 * NoFill;
              vec3 R = reflect(-V, n);
              vec3 envRefl = sampleStudioRoomEnv(R) * mix(1.0, 0.30, rPbr);

              // 机房没有地面接收阴影，用贴地变暗模拟接触阴影，让设备“站”在地上
              float plantAo = mix(0.58, 1.0, smoothstep(-0.55, 0.35, vWorldPos.y));
              lit = (kd * linAlb * diffIrr + F * (uSunColor * (specKey + specFill) + envRefl)) * plantAo;
              // 冷色轮廓光：只加在竖直面，把设备轮廓从深色背景里勾出来，地面不受影响
              float rimMask = 1.0 - smoothstep(0.55, 0.85, n.y);
              lit += vec3(0.10, 0.22, 0.38) * pow(1.0 - NoV, 3.0) * rimMask * 0.55;
              emis = pow(max(uEmissive + extraEmis, vec3(0.0)), vec3(1.6));
            }

            if (uPipeLook > 0.5 && uPipeLook < 1.5) {
              outAlpha = clamp(0.12 + 0.60 * pow(1.0 - abs(vViewNormZ), 2.3), 0.12, 0.78);
            } else if (uPipeLook > 1.5) {
              float cutRim = smoothstep(-0.20, 0.06, vViewNormZ);
              lit = mix(lit, vec3(0.24, 0.72, 0.86), cutRim * 0.76);
              emis += vec3(0.08, 0.42, 0.58) * cutRim * 0.42;
              outAlpha = 0.96;
            }

            if (uFlowMode > 0.5) {
              if (uHasPipeArc > 0.5) {
                vec3 T = normalize(vPipeTanV);
                vec3 toCam = -vPipeAxisV;
                vec3 F = toCam - T * dot(toCam, T);
                float fl = length(F);
                F = fl > 1e-6 ? (F / fl) : vec3(0.0, 1.0, 0.0);
                vec3 rad = vPipePosV - vPipeAxisV;
                rad -= T * dot(rad, T);
                float rl = length(rad);
                vec3 nr = rl > 1e-6 ? (rad / rl) : F;
                float facing = dot(nr, F);
                float P = max(uPipePeriod, 0.35);
                float x = vPipeArc - fract(uFlowPhase * 0.32 / P) * P - uPipeChev.x * (1.0 - abs(facing));
                float lo = fract(x / P) * P;
                float aa = clamp(fwidth(x) * 0.8, 1e-5, uPipeChev.y * 0.22);
                float chevA = 0.0;
                for (int k = 0; k < 3; k++) {
                  float thick = uPipeChev.y * (0.62 + 0.19 * float(k));
                  float d = abs(lo - (uPipeChev.w + float(k) * uPipeChev.z)) - thick * 0.5;
                  chevA = max(chevA, (1.0 - smoothstep(-aa, aa, d)) * (0.15 + 0.42 * float(k)));
                }
                float visChev = chevA * smoothstep(0.35, 0.75, facing);
                lit = mix(lit, vec3(0.92, 0.95, 0.98), clamp(visChev * 0.86, 0.0, 1.0));
                emis += vec3(0.88, 0.94, 1.0) * (visChev * visChev * 0.36);
                outAlpha = max(outAlpha, visChev * 0.92);
              } else {
                float s = uFlowMode < 1.5 ? (vUv.x * uPipeLen) : (vUv.y * 2.2);
                float circ = uFlowMode < 1.5 ? vUv.y : vUv.x;
                float lat = abs(fract(circ * 3.0) - 0.5) * 2.0;
                float period = 0.52;
                float p = fract((s + lat * 0.14 - uFlowPhase) / period);
                float band = 1.0 - smoothstep(0.08, 0.19, abs(p - 0.5));
                float chev = band * (1.0 - smoothstep(0.68, 0.92, lat));
                lit = mix(lit, vec3(0.92, 0.95, 0.98), chev * 0.80);
                emis += vec3(0.84, 0.92, 0.98) * (chev * 0.34);
                outAlpha = max(outAlpha, chev * 0.90);
              }
            }

            vec3 finalRgb = lit + emis;
            if (uFogDensity > 0.00001) {
              if (uPhysMode > 0.5) {
                float distM = length(rawEye - rawPos);
                bool isCampusBld = (uIsOuter < 0.5) && (uMatKind < 1.5 || (uMatKind > 7.5 && uMatKind < 8.5));
                float effDens = uFogDensity * (isCampusBld ? uBldFog : 1.0);
                float fogF = 1.0 - exp(-pow(distM * effDens, 2.0));
                finalRgb = mix(finalRgb, uFogColor, clamp(fogF, 0.0, 0.965));
              } else {
                float camDist = length(uEyePos - vWorldPos);
                float fogF = 1.0 - exp(-pow(camDist * uFogDensity, 1.6));
                finalRgb = mix(finalRgb, pow(max(uFogColor, vec3(0.0)), vec3(2.2)), clamp(fogF, 0.0, 0.84));
              }
            }

            float effExp = uPhysMode > 0.5 ? uExposure : 1.05;
            float effSat = uPhysMode > 0.5 ? (uSaturation * 0.96) : 0.93;
            finalRgb = acesFilm(max(finalRgb, vec3(0.0)) * effExp);
            float luma = dot(finalRgb, vec3(0.2126, 0.7152, 0.0722));
            finalRgb = clamp(mix(vec3(luma), finalRgb, effSat), 0.0, 1.0);
            finalRgb = pow(finalRgb, vec3(1.0 / 2.2));
            outColor = vec4(finalRgb, outAlpha);
          }`;
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
        gl.bindAttribLocation(prog, 0, "aPos");
        gl.bindAttribLocation(prog, 1, "aNorm");
        gl.bindAttribLocation(prog, 2, "aUv");
        gl.bindAttribLocation(prog, 3, "aPipeArcAxis");
        gl.bindAttribLocation(prog, 4, "aPipeTan");
        gl.linkProgram(prog);
        this.prog = prog;
        this.uMvp = gl.getUniformLocation(prog, "uMvp");
        this.uModel = gl.getUniformLocation(prog, "uModel");
        this.uView = gl.getUniformLocation(prog, "uView");
        this.uLightVp = gl.getUniformLocation(prog, "uLightVp");
        this.uBaseColor = gl.getUniformLocation(prog, "uBaseColor");
        this.uEmissive = gl.getUniformLocation(prog, "uEmissive");
        this.uTex = gl.getUniformLocation(prog, "uTex");
        this.uHasTex = gl.getUniformLocation(prog, "uHasTex");
        this.uEyePos = gl.getUniformLocation(prog, "uEyePos");
        this.uRoughness = gl.getUniformLocation(prog, "uRoughness");
        this.uMetallic = gl.getUniformLocation(prog, "uMetallic");
        this.uTime = gl.getUniformLocation(prog, "uTime");
        this.uFlowMode = gl.getUniformLocation(prog, "uFlowMode");
        this.uPipeLen = gl.getUniformLocation(prog, "uPipeLen");
        this.uFlowPhase = gl.getUniformLocation(prog, "uFlowPhase");
        this.uPipeLook = gl.getUniformLocation(prog, "uPipeLook");
        this.uHasPipeArc = gl.getUniformLocation(prog, "uHasPipeArc");
        this.uPipePeriod = gl.getUniformLocation(prog, "uPipePeriod");
        this.uPipeChev = gl.getUniformLocation(prog, "uPipeChev");
        this.uHemiSky = gl.getUniformLocation(prog, "uHemiSky");
        this.uHemiGround = gl.getUniformLocation(prog, "uHemiGround");
        this.uHemiIntensity = gl.getUniformLocation(prog, "uHemiIntensity");
        this.uSunDir = gl.getUniformLocation(prog, "uSunDir");
        this.uSunColor = gl.getUniformLocation(prog, "uSunColor");
        this.uSunIntensity = gl.getUniformLocation(prog, "uSunIntensity");
        this.uMoonDir = gl.getUniformLocation(prog, "uMoonDir");
        this.uMoonIntensity = gl.getUniformLocation(prog, "uMoonIntensity");
        this.uPhysMode = gl.getUniformLocation(prog, "uPhysMode");
        this.uExposure = gl.getUniformLocation(prog, "uExposure");
        this.uSaturation = gl.getUniformLocation(prog, "uSaturation");
        this.uFogColor = gl.getUniformLocation(prog, "uFogColor");
        this.uFogDensity = gl.getUniformLocation(prog, "uFogDensity");
        this.uBldFog = gl.getUniformLocation(prog, "uBldFog");
        this.uWetness = gl.getUniformLocation(prog, "uWetness");
        this.uSnowCover = gl.getUniformLocation(prog, "uSnowCover");
        this.uWindowLit = gl.getUniformLocation(prog, "uWindowLit");
        this.uNightLit = gl.getUniformLocation(prog, "uNightLit");
        this.uWindAmt = gl.getUniformLocation(prog, "uWindAmt");
        this.uGrassColor = gl.getUniformLocation(prog, "uGrassColor");
        this.uFoliageColor = gl.getUniformLocation(prog, "uFoliageColor");
        this.uSkyRefl = gl.getUniformLocation(prog, "uSkyRefl");
        this.uWinRate = gl.getUniformLocation(prog, "uWinRate");
        this.uMatKind = gl.getUniformLocation(prog, "uMatKind");
        this.uIsOuter = gl.getUniformLocation(prog, "uIsOuter");
        this.uOuterDim = gl.getUniformLocation(prog, "uOuterDim");
        this.uIsGrass = gl.getUniformLocation(prog, "uIsGrass");
        this.uNormCenter = gl.getUniformLocation(prog, "uNormCenter");
        this.uNormScale = gl.getUniformLocation(prog, "uNormScale");
        this.uUrbanGrid = gl.getUniformLocation(prog, "uUrbanGrid");
        this.uGroundMask = gl.getUniformLocation(prog, "uGroundMask");
        this.uRoofMaskOn = gl.getUniformLocation(prog, "uRoofMaskOn");
        this.uRoofMaskY = gl.getUniformLocation(prog, "uRoofMaskY");
        this.uRoofMaskR0 = gl.getUniformLocation(prog, "uRoofMaskR0");
        this.uRoofMaskR1 = gl.getUniformLocation(prog, "uRoofMaskR1");
        this.uShadowMap = gl.getUniformLocation(prog, "uShadowMap");
        this.uShadowOn = gl.getUniformLocation(prog, "uShadowOn");
        this.aPos = gl.getAttribLocation(prog, "aPos");
        this.aNorm = gl.getAttribLocation(prog, "aNorm");
        this.aUv = gl.getAttribLocation(prog, "aUv");

        // 2) 5-Octave FBM Volumetric Cloud, HDR Sun/Moon, Starfield & Lightning Sky Dome Program
        const skyVs = `#version 300 es
          precision highp float;
          out vec2 vClip;
          void main() {
            vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
            vClip = p;
            gl_Position = vec4(p, 0.9999, 1.0);
          }`;
        const skyFs = `#version 300 es
          precision highp float;
          in vec2 vClip;
          uniform mat4 uInvVP;
          uniform vec3 uEyePos;
          uniform float uTime;
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uHorizonSun;
          uniform vec3 uNadir;
          uniform vec3 uGlow;
          uniform vec3 uNebula;
          uniform vec3 uSunDir;
          uniform vec3 uSunCol;
          uniform vec3 uMoonDir;
          uniform float uStarAmt;
          uniform float uCloudAmt;
          uniform float uStratus;
          uniform float uStorm;
          uniform float uDay;
          uniform float uCityGlow;
          uniform float uMurk;
          uniform vec3 uFogCol;
          uniform float uFlash;
          uniform vec2 uWind;
          uniform float uPhysMode;
          uniform float uExposure;
          uniform float uSaturation;
          out vec4 outColor;

          float hash31(vec3 p) {
            p = fract(p * vec3(443.897, 441.423, 437.195));
            p += dot(p, p.yzx + 19.19);
            return fract((p.x + p.y) * p.z);
          }
          float hash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
          }
          float vnoise2(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
              mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }
          float fbm5(vec2 p) {
            float s = 0.0, a = 0.5;
            mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
            for (int i = 0; i < 5; i++) {
              s += a * vnoise2(p);
              p = rot * p * 2.03 + vec2(13.1, 7.7);
              a *= 0.5;
            }
            return s;
          }
          vec3 acesSky(vec3 x) {
            return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
          }

          void main() {
            vec4 farH = uInvVP * vec4(vClip, 1.0, 1.0);
            vec3 farW = farH.xyz / max(abs(farH.w), 1e-5);
            vec3 rd = normalize(farW - uEyePos);
            vec3 sDir = normalize(uSunDir);

            if (uPhysMode < 0.5) {
              float up = max(rd.y, 0.0);
              float dn = max(-rd.y, 0.0);
              vec3 col = rd.y >= 0.0
                ? mix(uHorizon, uZenith, pow(up, 0.52))
                : mix(uHorizon, uNadir, pow(dn, 0.58));
              float horzRibbon = exp(-abs(rd.y) * 10.5);
              float horzHaze = exp(-abs(rd.y) * 3.1);
              col += uGlow * (horzRibbon * 0.22 + horzHaze * 0.08);
              float mu0 = max(dot(rd, sDir), 0.0);
              if (sDir.y > -0.08) {
                col += uGlow * (pow(mu0, 5.0) * 0.18 + pow(mu0, 36.0) * 0.24) * (1.0 - uCloudAmt * 0.65);
              }
              if (rd.y > -0.02) {
                vec2 skyUv = rd.xz / (abs(rd.y) + 0.34);
                float w1 = sin(skyUv.x * 1.45 + uTime * 0.04 + sin(skyUv.y * 1.2 - uTime * 0.03));
                float w2 = cos(skyUv.y * 1.9 - uTime * 0.035 + sin(skyUv.x * 1.7));
                float veil = smoothstep(-0.25, 0.82, w1 * 0.55 + w2 * 0.45);
                float domeMask = smoothstep(-0.02, 0.34, rd.y) * (1.0 - smoothstep(0.66, 0.98, rd.y));
                col = mix(col, mix(uNebula, vec3(0.76, 0.80, 0.86), uCloudAmt * 0.5), veil * domeMask * (0.11 + uCloudAmt * 0.32));
              }
              if (uStarAmt > 0.01 && rd.y > 0.04) {
                vec3 cell = floor(rd * 210.0);
                vec3 f = fract(rd * 210.0) - 0.5;
                float h = hash31(cell);
                if (h > 0.9915) {
                  float d = length(f);
                  float spark = smoothstep(0.38, 0.04, d);
                  float tw = 0.65 + 0.35 * sin(uTime * 1.9 + h * 97.0);
                  float starVis = smoothstep(0.05, 0.38, rd.y) * uStarAmt * (1.0 - uCloudAmt * 0.85);
                  col += mix(vec3(0.85, 0.93, 1.0), uGlow, 0.32) * spark * tw * starVis * 0.72;
                }
              }
              float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
              col += (ign - 0.5) / 255.0;
              outColor = vec4(max(col, vec3(0.0)), 1.0);
              return;
            }

            // Physical Taiyuan Atmospheric Dome + 2.2km 5-Octave FBM Clouds + Sun/Moon/Stars/Lightning
            float up = max(rd.y, 0.0);
            float dn = max(-rd.y, 0.0);
            vec2 rdXZ = length(rd.xz) > 1e-4 ? normalize(rd.xz) : vec2(1.0, 0.0);
            vec2 sunXZ = length(sDir.xz) > 1e-4 ? normalize(sDir.xz) : vec2(1.0, 0.0);
            float azSun = pow(max(dot(rdXZ, sunXZ), 0.0), 2.6);
            vec3 horzMix = mix(uHorizon, uHorizonSun, azSun * smoothstep(-0.22, 0.35, sDir.y));
            vec3 col = rd.y >= 0.0
              ? mix(horzMix, uZenith, pow(up, 0.55))
              : mix(horzMix, uNadir, pow(dn, 0.65));
            col += uHorizonSun * (exp(-abs(rd.y) * 6.5) * azSun * 0.28 * smoothstep(-0.18, 0.28, sDir.y));

            float mu = max(dot(rd, sDir), 0.0);
            float sunVis = smoothstep(-0.06, 0.06, sDir.y) * (1.0 - clamp(uCloudAmt * 0.88 + uMurk * 0.85, 0.0, 0.96));
            if (sunVis > 0.002) {
              float disc = smoothstep(0.99935, 0.99986, mu);
              float corona = pow(mu, 10.0) * 0.16 + pow(mu, 110.0) * 0.65;
              col += uSunCol * (disc * 4.5 + corona) * sunVis;
            }

            vec3 mDir = normalize(uMoonDir);
            float muMoon = max(dot(rd, mDir), 0.0);
            float moonVis = (1.0 - smoothstep(0.08, 0.45, uDay)) * (1.0 - clamp(uCloudAmt * 0.85 + uMurk * 0.8, 0.0, 0.95));
            if (moonVis > 0.01 && rd.y > 0.0) {
              float mDisc = smoothstep(0.99955, 0.99988, muMoon);
              float mHalo = pow(muMoon, 48.0) * 0.14 + pow(muMoon, 8.0) * 0.03;
              col += vec3(0.76, 0.84, 1.0) * (mDisc * 1.85 + mHalo) * moonVis;
            }

            if (uStarAmt > 0.01 && rd.y > 0.02) {
              vec3 cell = floor(rd * 340.0);
              vec3 f = fract(rd * 340.0) - 0.5;
              float h = hash31(cell);
              if (h > 0.992) {
                float spark = smoothstep(0.36, 0.03, length(f));
                float tw = 0.62 + 0.38 * sin(uTime * 2.1 + h * 113.0);
                float sMask = smoothstep(0.03, 0.32, rd.y) * uStarAmt * (1.0 - clamp(uCloudAmt * 1.15 + uMurk, 0.0, 1.0));
                col += vec3(0.84, 0.91, 1.0) * spark * tw * sMask * 0.95;
              }
            }

            if (uCloudAmt > 0.015 && rd.y > -0.01) {
              vec2 cUv = rd.xz / max(rd.y + 0.09, 0.045) * 1.12 + uWind * uTime * 0.038;
              float fCum = fbm5(cUv * 1.32);
              float fStr = fbm5(cUv * 0.52 + vec2(9.4, 4.2));
              float cField = mix(fCum, fStr * 0.88 + 0.12, uStratus);
              float thresh = mix(0.68, 0.22, clamp(uCloudAmt, 0.0, 1.0));
              float edgeSoft = mix(0.18, 0.32, uStratus);
              float dens = smoothstep(thresh, thresh + edgeSoft, cField);
              float horzFade = smoothstep(-0.01, 0.16, rd.y);
              float cAlpha = clamp(dens * horzFade * clamp(uCloudAmt * 1.18, 0.0, 0.98), 0.0, 0.97);
              if (cAlpha > 0.003) {
                float fLit = fbm5(cUv * 1.32 + sDir.xz * 0.18);
                float selfLit = clamp(0.5 + (fCum - fLit) * 2.4, 0.12, 1.0);
                vec3 dayTop = mix(vec3(0.95, 0.96, 0.98), uSunCol * 1.05, 0.35);
                vec3 dayBase = mix(vec3(0.46, 0.50, 0.56), vec3(0.15, 0.17, 0.21), uStorm * 0.85);
                vec3 nightBase = vec3(0.035, 0.045, 0.068) + vec3(1.0, 0.60, 0.28) * (uCityGlow * 0.16);
                vec3 cBody = mix(nightBase, mix(dayBase, dayTop, selfLit), clamp(uDay * 0.92 + 0.08, 0.0, 1.0));
                float silver = pow(mu, 7.0) * (1.0 - dens * 0.55) * sunVis;
                cBody += uSunCol * silver * 0.65;
                cBody += vec3(0.75, 0.86, 1.0) * uFlash * (0.45 + 0.55 * (1.0 - selfLit));
                col = mix(col, cBody, cAlpha);
              }
            }

            if (uFlash > 0.01) {
              col += vec3(0.68, 0.80, 1.0) * uFlash * 0.42 * exp(-max(rd.y, 0.0) * 1.9);
              if (rd.y > -0.02 && rd.y < 0.58) {
                float slotSeed = floor(uTime / 2.15);
                float boltAz = (fract(sin(slotSeed * 73.1) * 43758.5) - 0.5) * 2.4;
                float ang = atan(rd.x, -rd.z);
                float jag = (fbm5(vec2(rd.y * 16.0, slotSeed * 3.7)) - 0.5) * 0.11
                          + (fbm5(vec2(rd.y * 42.0, slotSeed * 9.1)) - 0.5) * 0.035;
                float dBolt = abs(ang - boltAz - jag);
                float trunk = exp(-dBolt * 260.0) * smoothstep(0.56, 0.36, rd.y) * smoothstep(-0.02, 0.03, rd.y);
                float halo = exp(-dBolt * 32.0) * 0.35 * smoothstep(0.58, 0.25, rd.y);
                col += vec3(0.82, 0.90, 1.0) * (trunk * 3.8 + halo) * uFlash;
              }
            }

            float horzVeil = exp(-max(rd.y, 0.0) * mix(9.5, 2.2, uMurk));
            col = mix(col, uFogCol, clamp(uMurk * 0.82 + horzVeil * (0.28 + uMurk * 0.65), 0.0, 0.96));

            col = acesSky(max(col, vec3(0.0)) * uExposure);
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            col = clamp(mix(vec3(luma), col, uSaturation), 0.0, 1.0);
            col = pow(col, vec3(1.0 / 2.2));
            float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            col += (ign - 0.5) / 255.0;
            outColor = vec4(max(col, vec3(0.0)), 1.0);
          }`;
        const skyProg = gl.createProgram();
        gl.attachShader(skyProg, compile(gl.VERTEX_SHADER, skyVs));
        gl.attachShader(skyProg, compile(gl.FRAGMENT_SHADER, skyFs));
        gl.linkProgram(skyProg);
        this.skyProg = skyProg;
        this.skyVao = gl.createVertexArray();
        this.uSkyInvVP = gl.getUniformLocation(skyProg, "uInvVP");
        this.uSkyEyePos = gl.getUniformLocation(skyProg, "uEyePos");
        this.uSkyTime = gl.getUniformLocation(skyProg, "uTime");
        this.uSkyZenith = gl.getUniformLocation(skyProg, "uZenith");
        this.uSkyHorizon = gl.getUniformLocation(skyProg, "uHorizon");
        this.uSkyHorizonSun = gl.getUniformLocation(skyProg, "uHorizonSun");
        this.uSkyNadir = gl.getUniformLocation(skyProg, "uNadir");
        this.uSkyGlow = gl.getUniformLocation(skyProg, "uGlow");
        this.uSkyNebula = gl.getUniformLocation(skyProg, "uNebula");
        this.uSkySunDir = gl.getUniformLocation(skyProg, "uSunDir");
        this.uSkySunCol = gl.getUniformLocation(skyProg, "uSunCol");
        this.uSkyMoonDir = gl.getUniformLocation(skyProg, "uMoonDir");
        this.uSkyStarAmt = gl.getUniformLocation(skyProg, "uStarAmt");
        this.uSkyCloudAmt = gl.getUniformLocation(skyProg, "uCloudAmt");
        this.uSkyStratus = gl.getUniformLocation(skyProg, "uStratus");
        this.uSkyStorm = gl.getUniformLocation(skyProg, "uStorm");
        this.uSkyDay = gl.getUniformLocation(skyProg, "uDay");
        this.uSkyCityGlow = gl.getUniformLocation(skyProg, "uCityGlow");
        this.uSkyMurk = gl.getUniformLocation(skyProg, "uMurk");
        this.uSkyFogCol = gl.getUniformLocation(skyProg, "uFogCol");
        this.uSkyFlash = gl.getUniformLocation(skyProg, "uFlash");
        this.uSkyWind = gl.getUniformLocation(skyProg, "uWind");
        this.uSkyPhysMode = gl.getUniformLocation(skyProg, "uPhysMode");
        this.uSkyExposure = gl.getUniformLocation(skyProg, "uExposure");
        this.uSkySaturation = gl.getUniformLocation(skyProg, "uSaturation");

        // 3) Indoor / Blueprint Holo Stage Grid Program
        const stageVs = `#version 300 es
          precision highp float;
          uniform mat4 uVp;
          uniform float uGroundY;
          uniform float uExtent;
          out vec2 vXZ;
          void main() {
            vec2 corner = vec2(
              (gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4) ? 1.0 : -1.0,
              (gl_VertexID == 2 || gl_VertexID == 4 || gl_VertexID == 5) ? 1.0 : -1.0
            );
            vXZ = corner * uExtent;
            gl_Position = uVp * vec4(vXZ.x, uGroundY, vXZ.y, 1.0);
          }`;
        const stageFs = `#version 300 es
          precision highp float;
          in vec2 vXZ;
          uniform vec3 uEyePos;
          uniform float uGroundY;
          uniform float uStageRad;
          uniform float uTime;
          uniform vec3 uGridMinor;
          uniform vec3 uGridMajor;
          uniform vec3 uRing;
          uniform vec3 uShadowTint;
          uniform float uSingleGrid;
          uniform float uGridSpan;
          uniform float uGridStep;
          out vec4 outColor;
          void main() {
            vec3 worldP = vec3(vXZ.x, uGroundY, vXZ.y);
            vec3 V = normalize(uEyePos - worldP);
            float grazeFade = smoothstep(0.02, 0.18, abs(V.y));
            if (uSingleGrid > 0.05) {
              // 150 scene.js buildBaseGrid: pure bounded square GridHelper (zero floor plane, zero muddy shadow stain)
              float halfSpan = max(uGridSpan, max(uStageRad * 1.45, 2.2));
              if (abs(vXZ.x) > halfSpan || abs(vXZ.y) > halfSpan) discard;
              float stepSz = max(uGridStep, 0.02);
              vec2 uvCell = vXZ / stepSz;
              vec2 fwCell = max(fwidth(uvCell), vec2(1e-4));
              vec2 gCell = abs(fract(uvCell - 0.5) - 0.5) / fwCell;
              float lineSub = 1.0 - clamp(min(gCell.x, gCell.y), 0.0, 1.0);
              vec2 fwAxis = max(fwidth(vXZ), vec2(1e-4));
              float axisLine = 1.0 - clamp(min(abs(vXZ.x) / fwAxis.x, abs(vXZ.y) / fwAxis.y), 0.0, 1.0);
              float borderDist = min(halfSpan - abs(vXZ.x), halfSpan - abs(vXZ.y));
              float borderLine = 1.0 - clamp(borderDist / max(fwAxis.x, fwAxis.y), 0.0, 1.0);
              float majMask = clamp(max(axisLine, borderLine * 0.85), 0.0, 1.0);
              float lineMask = clamp(max(lineSub, majMask), 0.0, 1.0);
              float gAlpha = lineMask * clamp(uSingleGrid, 0.15, 0.85) * grazeFade;
              if (gAlpha < 0.004) discard;
              vec3 gCol = mix(uGridMinor, uGridMajor, majMask);
              outColor = vec4(gCol, gAlpha);
              return;
            }
            float r = length(vXZ);
            float maxR = max(uStageRad * 4.2, 15.0);
            if (r > maxR) discard;
            float distFade = exp(-(r * r) / (maxR * maxR * 0.34)) * (1.0 - smoothstep(maxR * 0.68, maxR, r));
            float footR = max(uStageRad, 1.8);
            float contactShadow = exp(-(r * r) / (footR * footR * 0.72)) * 0.50;
            vec2 uvMin = vXZ / 0.55;
            vec2 fwMin = max(fwidth(uvMin), vec2(1e-4));
            vec2 gMin = abs(fract(uvMin - 0.5) - 0.5) / fwMin;
            float lineMin = 1.0 - clamp(min(gMin.x, gMin.y), 0.0, 1.0);
            vec2 uvMaj = vXZ / 2.75;
            vec2 fwMaj = max(fwidth(uvMaj), vec2(1e-4));
            vec2 gMaj = abs(fract(uvMaj - 0.5) - 0.5) / fwMaj;
            float lineMaj = 1.0 - clamp(min(gMaj.x, gMaj.y), 0.0, 1.0);
            float gridFade = distFade * grazeFade;
            vec2 cellMaj = (fract(uvMaj + 0.5) - 0.5) * 2.75;
            float armMask = 1.0 - smoothstep(0.08, 0.13, max(abs(cellMaj.x), abs(cellMaj.y)));
            float crossHair = lineMaj * armMask;
            float fwR = max(fwidth(r), 1e-4);
            float r1 = footR * 1.14;
            float r2 = footR * 1.56;
            float ring1 = 1.0 - smoothstep(0.65, 1.85, abs(r - r1) / fwR);
            float ang = atan(vXZ.y, vXZ.x);
            float dash2 = smoothstep(-0.15, 0.35, sin(ang * 8.0 - uTime * 0.32));
            float ring2 = (1.0 - smoothstep(0.55, 1.75, abs(r - r2) / fwR)) * (0.35 + 0.65 * dash2);
            float tickBand = smoothstep(r1 * 1.01, r1 * 1.022, r) * (1.0 - smoothstep(r1 * 1.062, r1 * 1.08, r));
            float tickBandMaj = smoothstep(r1 * 1.008, r1 * 1.02, r) * (1.0 - smoothstep(r1 * 1.095, r1 * 1.115, r));
            float t72 = abs(fract(ang * 72.0 / 6.2831853 + 0.5) - 0.5) / max(fwidth(ang * 72.0 / 6.2831853), 1e-4);
            float t12 = abs(fract(ang * 12.0 / 6.2831853 + 0.5) - 0.5) / max(fwidth(ang * 12.0 / 6.2831853), 1e-4);
            float ticks = (1.0 - clamp(t72, 0.0, 1.0)) * tickBand * 0.48 + (1.0 - clamp(t12, 0.0, 1.0)) * tickBandMaj * 0.85;
            float axisOut = smoothstep(footR * 0.85, footR * 1.18, r) * (1.0 - smoothstep(r2 * 1.02, r2 * 1.38, r));
            float axLine = (1.0 - clamp(min(abs(vXZ.x) / max(fwidth(vXZ.x), 1e-4), abs(vXZ.y) / max(fwidth(vXZ.y), 1e-4)), 0.0, 1.0)) * axisOut;
            float wavePh = fract(r / (footR * 1.55) - uTime * 0.075);
            float pulse = (1.0 - smoothstep(0.0, 0.14, abs(wavePh - 0.5))) * smoothstep(footR * 0.45, footR * 1.05, r) * (1.0 - smoothstep(r2 * 0.9, r2 * 1.35, r)) * 0.12;
            float holoAlpha = clamp(
              lineMin * 0.13 * gridFade +
              lineMaj * 0.28 * gridFade +
              crossHair * 0.42 * gridFade +
              (ring1 * 0.58 + ring2 * 0.34 + ticks * 0.62 + axLine * 0.36 + pulse) * grazeFade,
              0.0,
              0.88
            );
            vec3 holoCol =
              uGridMinor * (lineMin * 0.28) +
              uGridMajor * (lineMaj * 0.55 + crossHair * 0.85 + axLine * 0.55) +
              uRing * (ring1 * 0.95 + ring2 * 0.62 + ticks * 0.92 + pulse * 1.6);
            float holoWeight = max(lineMin * 0.28 + lineMaj * 0.55 + crossHair * 0.85 + axLine * 0.55 + ring1 * 0.95 + ring2 * 0.62 + ticks * 0.92 + pulse * 1.6, 1e-4);
            holoCol /= holoWeight;
            float totalAlpha = clamp(contactShadow + holoAlpha * (1.0 - contactShadow * 0.35), 0.0, 0.90);
            if (totalAlpha < 0.003) discard;
            vec3 finalRgb = mix(uShadowTint, holoCol, clamp(holoAlpha / max(totalAlpha, 1e-4), 0.0, 1.0));
            outColor = vec4(finalRgb, totalAlpha);
          }`;
        const stageProg = gl.createProgram();
        gl.attachShader(stageProg, compile(gl.VERTEX_SHADER, stageVs));
        gl.attachShader(stageProg, compile(gl.FRAGMENT_SHADER, stageFs));
        gl.linkProgram(stageProg);
        this.stageProg = stageProg;
        this.stageVao = gl.createVertexArray();
        this.uStageVp = gl.getUniformLocation(stageProg, "uVp");
        this.uStageGroundY = gl.getUniformLocation(stageProg, "uGroundY");
        this.uStageExtent = gl.getUniformLocation(stageProg, "uExtent");
        this.uStageEyePos = gl.getUniformLocation(stageProg, "uEyePos");
        this.uStageRad = gl.getUniformLocation(stageProg, "uStageRad");
        this.uStageTime = gl.getUniformLocation(stageProg, "uTime");
        this.uStageGridMinor = gl.getUniformLocation(stageProg, "uGridMinor");
        this.uStageGridMajor = gl.getUniformLocation(stageProg, "uGridMajor");
        this.uStageRing = gl.getUniformLocation(stageProg, "uRing");
        this.uStageShadowTint = gl.getUniformLocation(stageProg, "uShadowTint");
        this.uStageSingleGrid = gl.getUniformLocation(stageProg, "uSingleGrid");
        this.uStageGridSpan = gl.getUniformLocation(stageProg, "uGridSpan");
        this.uStageGridStep = gl.getUniformLocation(stageProg, "uGridStep");

        // 4) Hardware-Instanced Quad Precipitation Program (Ribbon Raindrops, Splash Rings, 6-Petal Snowflakes, Dust & Fog Banks)
        const precipVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec2 aCorner;
          layout(location = 1) in vec4 aSeed;
          uniform mat4 uVp;
          uniform vec3 uEye;
          uniform vec3 uCenter;
          uniform vec3 uLookDir;
          uniform vec2 uViewport;
          uniform float uDpr;
          uniform float uProjScale;
          uniform float uM2N;
          uniform float uGroundY;
          uniform float uTime;
          uniform float uMode; // 1.0=rain ribbon, 2.0=snow crystal, 3.0=dust, 3.4=mist bank, 4.0=ground splash
          uniform float uIntensity;
          uniform float uPassTier; // 0.0=nearBox+lens, 1.0=campus-wide
          uniform vec2 uWind;
          uniform vec2 uBoxSpan; // precip-cover.js: [farSpanXZ, farTopY]
          uniform vec4 uNear;    // precip-cover.js nearBox: [cxNorm, czNorm, RNorm, eyeHm]
          uniform vec2 uNearY;   // precip-cover.js nearBox: [y0Norm, y1Norm]
          out vec2 vUv;
          out float vAlpha;
          out float vSizePx;
          out float vSpin;
          out float vLife;
          void main() {
            vUv = aCorner;
            vSizePx = 4.0;
            vSpin = aSeed.w * 6.2831853 + uTime * (0.75 - 1.5 * fract(aSeed.x * 13.7));
            vLife = 0.0;

            float activeGate = fract(aSeed.w * 7.31 + aSeed.z * 0.53);
            float activeLim = clamp(uIntensity * 1.06 + 0.04, 0.0, 1.0);
            if (activeGate > activeLim) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              vAlpha = 0.0;
              return;
            }

            float m2n = max(uM2N, 0.0005);
            vec2 vpPx = max(uViewport, vec2(1.0));
            bool isRain = uMode < 1.5;
            bool isWindStreak = uMode > 4.5;
            bool isSplash = uMode > 3.8 && !isWindStreak;

            // Mode 4.0: Expanding raindrop splash rings on real y=0m wet campus surface
            if (isSplash) {
              float life = fract(uTime * (1.85 + 1.05 * aSeed.w) + aSeed.z);
              vLife = life;
              float R = 185.0 * m2n;
              vec2 cenXZ = mix(uEye.xz, uCenter.xz, 0.72);
              vec2 b0 = cenXZ - 0.5 * R;
              vec2 wxz = b0 + mod(aSeed.xy * R - b0, R);
              float splashRadM = (0.45 + life * 1.65) * mix(0.85, 1.35, uIntensity);
              vec3 wp = vec3(wxz.x + aCorner.x * splashRadM * m2n, uGroundY + 0.07 * m2n, wxz.y + aCorner.y * splashRadM * m2n);
              gl_Position = uVp * vec4(wp, 1.0);
              vec2 q = abs(wxz - cenXZ) / (0.5 * R);
              float edge = 1.0 - smoothstep(0.74, 1.0, max(q.x, q.y));
              vAlpha = (1.0 - life) * smoothstep(0.0, 0.10, life) * edge * mix(0.38, 0.62, uIntensity);
              return;
            }

            // 150 precip-cover.js nearBox + EYE foreground lens box (works from 1.8m street level up to 180m bird's-eye!)
            float eyeHm = uNear.w;
            float lensGate = fract(aSeed.z * 13.7 + aSeed.x * 3.11);
            bool lowEye = (uPassTier < 0.5) && (lensGate < (1.0 - smoothstep(15.0, 38.0, eyeHm)) * 0.35);
            bool highLens = (uPassTier < 0.5) && !lowEye && (eyeHm >= 32.0) && (lensGate < 0.28);
            float R;
            float H;
            vec2 boxCenXZ;
            float boxY0;
            if (uPassTier > 0.5) {
              R = max(160.0, uBoxSpan.x) * m2n;
              H = max(76.0, uBoxSpan.y) * m2n;
              boxCenXZ = uCenter.xz;
              boxY0 = uGroundY;
            } else if (lowEye) {
              R = 18.0 * m2n;
              vec2 toNear = uNear.xy - uEye.xz;
              boxCenXZ = uEye.xz + toNear * (7.0 / max(0.4 * (uNear.z / m2n), 1.0));
              boxY0 = uNearY.x;
              H = max((uEye.y + 3.0 * m2n) - boxY0, 4.0 * m2n);
            } else if (highLens) {
              R = 36.0 * m2n;
              H = 44.0 * m2n;
              vec3 lc = uEye + uLookDir * (20.0 * m2n);
              boxCenXZ = lc.xz;
              boxY0 = max(uGroundY, lc.y - 0.5 * H);
            } else {
              R = max(40.0 * m2n, uNear.z);
              H = max(12.0 * m2n, uNearY.y - uNearY.x);
              boxCenXZ = uNear.xy;
              boxY0 = uNearY.x;
            }

            float fallM = isRain
              ? ((20.0 + 7.0 * aSeed.w) * mix(0.84, 1.18, uIntensity))
              : (isWindStreak
                ? (0.35 + 0.45 * aSeed.w)
                : (uMode < 2.5
                  ? (1.40 + 0.95 * aSeed.w)
                  : (uMode < 3.2 ? (0.52 + 0.40 * aSeed.w) : (0.10 + 0.08 * aSeed.w))));
            float windMul = isRain ? 3.2 : (isWindStreak ? 24.0 : (uMode < 2.5 ? 2.5 : (uMode < 3.2 ? 11.5 : 2.0)));
            vec2 driftXZ = uWind * uTime * windMul * m2n;
            vec2 b0 = boxCenXZ - 0.5 * R;
            vec2 wxz = b0 + mod(aSeed.xy * R + driftXZ - b0, R);
            float wy = boxY0 + (1.0 - fract(aSeed.z + (uTime * fallM * m2n) / H)) * H;

            if (!isRain) {
              float ph = aSeed.w * 25.0 + aSeed.x * 13.0;
              float flutAmp = (uMode < 2.5 ? 0.95 : (uMode < 3.2 ? 1.45 : 2.8)) * m2n;
              wxz += vec2(sin(uTime * 1.42 + ph), cos(uTime * 1.16 + ph * 1.3)) * flutAmp;
            }

            vec3 wp = vec3(wxz.x, wy, wxz.y);
            float dM = distance(wp, uEye) / m2n;
            vec2 q = abs(wxz - boxCenXZ) / (0.5 * R);
            float edge = 1.0 - smoothstep(0.72, 1.0, max(q.x, q.y));
            float nearFade = isRain ? smoothstep(1.5, 5.2, dM) : smoothstep(1.6, 4.8, dM);
            float farJoin = uPassTier > 0.5 ? smoothstep(26.0, 58.0, dM) : 1.0;

            // Mode 1.0: Crisp anti-aliased velocity-aligned raindrop streak (guaranteed pixel-center hit on 1x & 2x Retina)
            if (isWindStreak) {
              float along = aCorner.y * 0.5 + 0.5;
              float side = aCorner.x;
              float lenM = (uPassTier > 0.5 ? mix(5.5, 13.5, uIntensity) : mix(3.8, 9.2, uIntensity)) * (0.7 + 0.6 * aSeed.w);
              vec2 wDir2 = length(uWind) > 0.01 ? normalize(uWind) : vec2(0.86, 0.5);
              vec3 velDir = normalize(vec3(wDir2.x, -0.04 + 0.08 * sin(uTime * 2.2 + aSeed.x * 9.0), wDir2.y));
              vec3 pBotW = wp + velDir * (lenM * m2n);
              vec4 cTop = uVp * vec4(wp, 1.0);
              vec4 cBot = uVp * vec4(pBotW, 1.0);
              if (cTop.w <= 0.04 || cBot.w <= 0.04) {
                gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                vAlpha = 0.0;
                return;
              }
              vec2 sTop = (cTop.xy / cTop.w) * 0.5 * vpPx;
              vec2 sBot = (cBot.xy / cBot.w) * 0.5 * vpPx;
              vec2 sDelta = sBot - sTop;
              float sLen = length(sDelta);
              vec2 sDir = sLen > 0.001 ? (sDelta / sLen) : vec2(1.0, 0.0);
              float minLenPx = 18.0 * uDpr;
              if (sLen < minLenPx) {
                sBot = sTop + sDir * minLenPx;
                cBot.xy = (sBot / (0.5 * vpPx)) * cBot.w;
              }
              vec2 sPerp = vec2(-sDir.y, sDir.x);
              float halfWidthPx = (1.15 + 0.65 * aSeed.w) * uDpr;
              vec4 cPos = mix(cTop, cBot, along);
              cPos.xy += (sPerp * side * halfWidthPx / (0.5 * vpPx)) * cPos.w;
              gl_Position = cPos;
              vAlpha = mix(0.22, 0.48, uIntensity) * (0.65 + 0.35 * aSeed.w) * edge * nearFade * farJoin;
              return;
            }
            if (isRain) {
              float along = aCorner.y * 0.5 + 0.5;
              float side = aCorner.x;
              float lenM = uPassTier > 0.5
                ? (mix(1.65, 3.90, uIntensity) * clamp(dM / 110.0, 1.0, 2.5))
                : mix(1.35, 3.10, uIntensity);
              vec3 velDir = normalize(vec3(uWind.x * 0.55, -1.0, uWind.y * 0.55));
              vec3 pBotW = wp + velDir * (lenM * m2n);
              vec4 cTop = uVp * vec4(wp, 1.0);
              vec4 cBot = uVp * vec4(pBotW, 1.0);
              if (cTop.w <= 0.04 || cBot.w <= 0.04) {
                gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
                vAlpha = 0.0;
                return;
              }
              vec2 sTop = (cTop.xy / cTop.w) * 0.5 * vpPx;
              vec2 sBot = (cBot.xy / cBot.w) * 0.5 * vpPx;
              vec2 sDelta = sBot - sTop;
              float sLen = length(sDelta);
              vec2 sDir = sLen > 0.001 ? (sDelta / sLen) : vec2(0.0, -1.0);
              float minLenPx = (uPassTier > 0.5 ? mix(9.5, 18.5, uIntensity) : mix(11.5, 22.5, uIntensity)) * uDpr;
              if (sLen < minLenPx) {
                sBot = sTop + sDir * minLenPx;
                cBot.xy = (sBot / (0.5 * vpPx)) * cBot.w;
              }
              vec2 sPerp = vec2(-sDir.y, sDir.x);
              float halfWidthPx = clamp(mix(0.96, 1.48, uIntensity) * uDpr * mix(1.10, 0.80, clamp(dM / 280.0, 0.0, 1.0)), 0.92 * uDpr, 1.75 * uDpr);
              vec4 cPos = mix(cTop, cBot, along);
              cPos.xy += (sPerp * side * halfWidthPx / (0.5 * vpPx)) * cPos.w;
              gl_Position = cPos;
              float distAtten = uPassTier > 0.5 ? mix(1.0, 0.52, smoothstep(260.0, 700.0, dM)) : 1.0;
              float baseRainOp = (uPassTier > 0.5 ? mix(0.20, 0.38, uIntensity) : mix(0.28, 0.50, uIntensity)) * (0.82 + 0.32 * aSeed.w);
              vAlpha = baseRainOp * edge * nearFade * farJoin * distAtten;
              return;
            }

            // Modes 2.0 (Snow), 3.0 (Dust), 3.4 (Drifting Advection Fog/Mist Bank): Screen-facing billboard quad
            vec4 cCen = uVp * vec4(wp, 1.0);
            if (cCen.w <= 0.04) {
              gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
              vAlpha = 0.0;
              return;
            }
            float baseM = uMode < 2.5
              ? ((0.22 + 0.20 * aSeed.w) * (uPassTier > 0.5 ? 1.55 : 1.0))
              : (uMode < 3.2 ? (0.18 + 0.16 * aSeed.w) : (6.5 + 8.5 * aSeed.w));
            float minHalfPx = (uMode < 2.5 ? 2.4 : (uMode < 3.2 ? 2.0 : 22.0)) * uDpr;
            float maxHalfPx = (uMode < 2.5 ? 11.5 : (uMode < 3.2 ? 6.5 : 74.0)) * uDpr;
            float halfPx = clamp(0.5 * (baseM * uProjScale) / max(dM, 2.2), minHalfPx, maxHalfPx);
            vSizePx = halfPx * 2.0;
            cCen.xy += (aCorner * halfPx / (0.5 * vpPx)) * cCen.w;
            gl_Position = cCen;
            float baseOp = uMode < 2.5
              ? (0.82 + 0.18 * aSeed.w)
              : (uMode < 3.2 ? (0.56 + 0.24 * aSeed.w) : (0.11 + 0.08 * aSeed.w) * clamp(uIntensity, 0.3, 1.0));
            vAlpha = baseOp * edge * nearFade * farJoin;
          }`;
        const precipFs = `#version 300 es
          precision highp float;
          in vec2 vUv;
          in float vAlpha;
          in float vSizePx;
          in float vSpin;
          in float vLife;
          uniform vec3 uCol;
          uniform float uMode;
          uniform float uDpr;
          out vec4 outColor;
          void main() {
            if (vAlpha < 0.006) discard;

            // 1) Velocity-aligned raindrop streak with full-density center core & bright leading head
            if (uMode > 4.5) {
              float along = vUv.y * 0.5 + 0.5;
              float core = smoothstep(1.0, 0.15, abs(vUv.x));
              float taper = sin(along * 3.14159265);
              float a = vAlpha * core * taper;
              if (a < 0.008) discard;
              outColor = vec4(mix(uCol, vec3(0.86, 0.96, 1.0), 0.45), clamp(a, 0.0, 0.85));
              return;
            }
            if (uMode < 1.5) {
              float along = vUv.y * 0.5 + 0.5;
              float core = smoothstep(1.0, 0.34, abs(vUv.x));
              float longitudinal = smoothstep(0.0, 0.08, along) * mix(0.42, 1.0, along);
              float headGlow = smoothstep(0.72, 1.0, along) * 0.32;
              float a = vAlpha * core * min(1.18, longitudinal + headGlow);
              if (a < 0.008) discard;
              vec3 col = mix(uCol, vec3(0.96, 0.99, 1.0), smoothstep(0.60, 1.0, along) * 0.65);
              outColor = vec4(col, clamp(a, 0.0, 0.95));
              return;
            }

            float r = length(vUv);
            if (r > 1.0) discard;

            // 4) Expanding raindrop splash ripple ring on wet ground
            if (uMode > 3.8) {
              float ringR = 0.22 + vLife * 0.72;
              float ring = smoothstep(0.24, 0.03, abs(r - ringR));
              float crown = (1.0 - smoothstep(0.0, 0.32, r)) * (1.0 - smoothstep(0.0, 0.36, vLife));
              float a = vAlpha * (ring * 0.95 + crown * 0.76);
              if (a < 0.01) discard;
              outColor = vec4(mix(uCol, vec3(0.95, 0.99, 1.0), 0.52), clamp(a, 0.0, 0.92));
              return;
            }

            // 2) 6-petal crystalline snowflake + 150 cool-slate contrast rim
            if (uMode < 2.5) {
              float ang = atan(vUv.y, vUv.x) + vSpin;
              float arm6 = pow(abs(cos(ang * 3.0)), 6.0);
              float dendrite = pow(abs(cos(ang * 3.0 + 0.52)), 10.0) * smoothstep(0.24, 0.76, r);
              float crystal = smoothstep(0.98, 0.18, r / mix(0.56, 1.0, max(arm6, dendrite * 0.68)));
              float softCore = smoothstep(1.0, 0.12, r);
              float crystalMix = smoothstep(6.0 * uDpr, 12.0 * uDpr, vSizePx);
              float shape = mix(softCore, max(crystal, softCore * 0.55), crystalMix);
              float a = vAlpha * shape;
              if (a < 0.012) discard;
              vec3 rimTint = uCol * vec3(0.54, 0.62, 0.76);
              vec3 col = mix(uCol, rimTint, smoothstep(0.46, 0.92, r) * 0.68);
              outColor = vec4(col, clamp(a, 0.0, 0.96));
              return;
            }

            // 3.0 Dust motes & 3.4 Billowing advection fog/mist puffs
            float puff = uMode > 3.2
              ? pow(1.0 - r, 2.2) * (0.82 + 0.18 * sin(vUv.x * 3.5 + vSpin) * cos(vUv.y * 3.5 - vSpin))
              : pow(1.0 - r, 1.75);
            float a = vAlpha * puff;
            if (a < 0.006) discard;
            outColor = vec4(uCol, clamp(a, 0.0, 0.82));
          }`;
        const precipProg = gl.createProgram();
        gl.attachShader(precipProg, compile(gl.VERTEX_SHADER, precipVs));
        gl.attachShader(precipProg, compile(gl.FRAGMENT_SHADER, precipFs));
        gl.linkProgram(precipProg);
        if (!gl.getProgramParameter(precipProg, gl.LINK_STATUS)) {
          console.error("precipProg link failed:", gl.getProgramInfoLog(precipProg));
        }
        this.precipProg = precipProg;
        this.uPrecipVp = gl.getUniformLocation(precipProg, "uVp");
        this.uPrecipEye = gl.getUniformLocation(precipProg, "uEye");
        this.uPrecipCenter = gl.getUniformLocation(precipProg, "uCenter");
        this.uPrecipLookDir = gl.getUniformLocation(precipProg, "uLookDir");
        this.uPrecipViewport = gl.getUniformLocation(precipProg, "uViewport");
        this.uPrecipDpr = gl.getUniformLocation(precipProg, "uDpr");
        this.uPrecipProjScale = gl.getUniformLocation(precipProg, "uProjScale");
        this.uPrecipM2N = gl.getUniformLocation(precipProg, "uM2N");
        this.uPrecipGroundY = gl.getUniformLocation(precipProg, "uGroundY");
        this.uPrecipTime = gl.getUniformLocation(precipProg, "uTime");
        this.uPrecipMode = gl.getUniformLocation(precipProg, "uMode");
        this.uPrecipCol = gl.getUniformLocation(precipProg, "uCol");
        this.uPrecipIntensity = gl.getUniformLocation(precipProg, "uIntensity");
        this.uPrecipPassTier = gl.getUniformLocation(precipProg, "uPassTier");
        this.uPrecipWind = gl.getUniformLocation(precipProg, "uWind");
        this.uPrecipBoxSpan = gl.getUniformLocation(precipProg, "uBoxSpan");
        this.uPrecipNear = gl.getUniformLocation(precipProg, "uNear");
        this.uPrecipNearY = gl.getUniformLocation(precipProg, "uNearY");

        // Pre-allocate deterministic hardware-instanced VAO (40,000 particle seeds aligned with 150 TIERS.high)
        this.precipMaxInstances = 40000;
        const precipSeeds = new Float32Array(this.precipMaxInstances * 4);
        let pRng = 133791;
        const nextPRng = () => { pRng = (pRng * 1664525 + 1013904223) >>> 0; return pRng / 4294967296; };
        for (let i = 0; i < this.precipMaxInstances * 4; i++) precipSeeds[i] = nextPRng();
        this.precipVao = gl.createVertexArray();
        gl.bindVertexArray(this.precipVao);
        this.precipCornerBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.precipCornerBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(0, 0);
        this.precipSeedBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.precipSeedBuf);
        gl.bufferData(gl.ARRAY_BUFFER, precipSeeds, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(1, 1);
        gl.bindVertexArray(null);

        // 5) 3DGS Gaussian Splatting Program
        const splatVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec2 aQuad;
          layout(location = 1) in vec3 aSplatPos;
          layout(location = 2) in vec3 aSplatScale;
          layout(location = 3) in vec4 aSplatCol;
          uniform mat4 uProj;
          uniform mat4 uView;
          out vec2 vQuad;
          out vec4 vCol;
          void main() {
            vec4 viewCenter = uView * vec4(aSplatPos, 1.0);
            vec2 rad = clamp(aSplatScale.xy * 1.15, vec2(0.012), vec2(0.42));
            viewCenter.xy += aQuad * rad;
            gl_Position = uProj * viewCenter;
            vQuad = aQuad;
            vCol = aSplatCol;
          }`;
        const splatFs = `#version 300 es
          precision highp float;
          in vec2 vQuad;
          in vec4 vCol;
          out vec4 outColor;
          void main() {
            float r2 = dot(vQuad, vQuad);
            if (r2 > 4.0) discard;
            float alpha = exp(-0.55 * r2) * vCol.a;
            if (alpha < 0.012) discard;
            outColor = vec4(vCol.rgb, alpha);
          }`;
        const splatProg = gl.createProgram();
        gl.attachShader(splatProg, compile(gl.VERTEX_SHADER, splatVs));
        gl.attachShader(splatProg, compile(gl.FRAGMENT_SHADER, splatFs));
        gl.linkProgram(splatProg);
        this.splatProg = splatProg;
        this.uSplatProj = gl.getUniformLocation(splatProg, "uProj");
        this.uSplatView = gl.getUniformLocation(splatProg, "uView");
        this.splatQuadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.splatQuadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-2, -2, 2, -2, -2, 2, 2, 2]), gl.STATIC_DRAW);

        // 6) 150-Aligned `#070b12` Radial Veil & Additive 3D Campus Wireframe Programs
        const veilVs = `#version 300 es
          precision highp float;
          out vec2 vUv;
          void main() {
            vec2 p = vec2((gl_VertexID & 1) == 0 ? -1.0 : 1.0, (gl_VertexID & 2) == 0 ? -1.0 : 1.0);
            vUv = p * 0.5 + 0.5;
            gl_Position = vec4(p, 0.0, 1.0);
          }`;
        const veilFs = `#version 300 es
          precision highp float;
          in vec2 vUv;
          uniform float uVeil;
          out vec4 outColor;
          void main() {
            vec2 d = (vUv - vec2(0.5, 0.56)) * vec2(1.18, 0.96);
            float r = clamp(length(d) * 1.45, 0.0, 1.0);
            vec3 c0 = vec3(0.059, 0.114, 0.180);
            vec3 c1 = vec3(0.027, 0.043, 0.071);
            vec3 c2 = vec3(0.016, 0.027, 0.047);
            vec3 col = r < 0.58 ? mix(c0, c1, r / 0.58) : mix(c1, c2, (r - 0.58) / 0.42);
            outColor = vec4(col, clamp(uVeil, 0.0, 1.0));
          }`;
        const veilProg = gl.createProgram();
        gl.attachShader(veilProg, compile(gl.VERTEX_SHADER, veilVs));
        gl.attachShader(veilProg, compile(gl.FRAGMENT_SHADER, veilFs));
        gl.linkProgram(veilProg);
        this.veilProg = veilProg;
        this.uVeilAlpha = gl.getUniformLocation(veilProg, "uVeil");

        const lineArtVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec3 aPos;
          layout(location = 1) in vec4 aInfo;
          uniform mat4 uMvp;
          uniform float uRise;
          uniform float uRiseDur;
          out vec4 vInfo;
          out vec3 vRawPos;
          out float vRise;
          void main() {
            vInfo = aInfo;
            vec3 p = aPos;
            float r = 1.0;
            if (aInfo.x > 1.5) {
              float t = clamp((uRise - aInfo.z) / max(uRiseDur, 0.001), 0.0, 1.0);
              r = 1.0 - pow(1.0 - t, 3.0);
              if (aInfo.x > 2.5) p.y *= r;
            }
            vRise = r;
            vRawPos = p;
            gl_Position = uMvp * vec4(p, 1.0);
          }`;
        const lineArtFs = `#version 300 es
          precision highp float;
          in vec4 vInfo;
          in vec3 vRawPos;
          in float vRise;
          uniform vec2 uCenter;
          uniform float uGrid;
          uniform float uPlan;
          uniform float uKey;
          uniform float uFade;
          uniform float uTime;
          uniform float uOnlyKey;
          out vec4 outColor;
          void main() {
            if (uOnlyKey > 0.5 && vInfo.w < 0.5) discard;
            float kind = vInfo.x;
            float ord = vInfo.y;
            float isKey = vInfo.w;
            vec3 cCyan = vec3(0.133, 0.827, 0.933);
            vec3 cTeal = vec3(0.176, 0.831, 0.749);
            vec3 cIndigo = vec3(0.506, 0.549, 0.973);
            float a = 0.0;
            vec3 col = cCyan;
            if (kind < 0.5) {
              float d = length(vRawPos.xz - uCenter);
              a = uGrid * 0.055 * smoothstep(230.0, 40.0, d);
              col = mix(cCyan, cIndigo, 0.35);
            } else if (kind < 1.5) {
              float on = smoothstep(ord, ord + 0.015, uPlan);
              float head = exp(-abs(uPlan - ord) * 40.0) * step(ord, uPlan + 0.02);
              a = on * 0.32 + head * 0.58;
              col = mix(cTeal, cCyan, 0.5 + 0.5 * clamp(head, 0.0, 1.0));
            } else {
              float footWave = uPlan > 0.001 ? smoothstep(ord, ord + 0.015, uPlan) : step(0.02, vRise);
              float foot = max(footWave, step(0.02, vRise)) * (1.0 - step(2.5, kind));
              float body = step(2.5, kind) * smoothstep(0.0, 0.12, vRise);
              float growing = vRise * (1.0 - vRise) * 4.0;
              a = max(foot * 0.38, body * (0.52 + 0.45 * growing));
              col = mix(cCyan, cIndigo, clamp(vRawPos.y / 60.0, 0.0, 0.7));
              if (isKey > 0.5) {
                float pulse = 0.5 + 0.5 * sin(uTime * 4.2);
                col = mix(col, cCyan, uKey * 0.82);
                a *= 1.0 + uKey * (0.58 + 0.36 * pulse);
              }
            }
            a *= uFade;
            if (a < 0.003) discard;
            outColor = vec4(col * a, a);
          }`;
        const lineArtProg = gl.createProgram();
        gl.attachShader(lineArtProg, compile(gl.VERTEX_SHADER, lineArtVs));
        gl.attachShader(lineArtProg, compile(gl.FRAGMENT_SHADER, lineArtFs));
        gl.linkProgram(lineArtProg);
        this.lineArtProg = lineArtProg;
        this.uLineMvp = gl.getUniformLocation(lineArtProg, "uMvp");
        this.uLineCenter = gl.getUniformLocation(lineArtProg, "uCenter");
        this.uLineGrid = gl.getUniformLocation(lineArtProg, "uGrid");
        this.uLinePlan = gl.getUniformLocation(lineArtProg, "uPlan");
        this.uLineRise = gl.getUniformLocation(lineArtProg, "uRise");
        this.uLineRiseDur = gl.getUniformLocation(lineArtProg, "uRiseDur");
        this.uLineKey = gl.getUniformLocation(lineArtProg, "uKey");
        this.uLineFade = gl.getUniformLocation(lineArtProg, "uFade");
        this.uLineTime = gl.getUniformLocation(lineArtProg, "uTime");
        this.uLineOnlyKey = gl.getUniformLocation(lineArtProg, "uOnlyKey");

        // 7) 150 `campus-glow.js` 0.8m BackSide Building Halo Shell Program (`cullFace(gl.FRONT)`)
        const shellVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec3 aPos;
          uniform mat4 uShellMvp;
          void main() {
            gl_Position = uShellMvp * vec4(aPos, 1.0);
          }`;
        const shellFs = `#version 300 es
          precision highp float;
          uniform vec4 uShellCol;
          out vec4 outColor;
          void main() {
            outColor = uShellCol;
          }`;
        const shellProg = gl.createProgram();
        gl.attachShader(shellProg, compile(gl.VERTEX_SHADER, shellVs));
        gl.attachShader(shellProg, compile(gl.FRAGMENT_SHADER, shellFs));
        gl.bindAttribLocation(shellProg, 0, "aPos");
        gl.linkProgram(shellProg);
        this.shellProg = shellProg;
        this.uShellMvp = gl.getUniformLocation(shellProg, "uShellMvp");
        this.uShellCol = gl.getUniformLocation(shellProg, "uShellCol");
        {
          const mkPosVao = (arr) => {
            const v = gl.createVertexArray();
            gl.bindVertexArray(v);
            const b = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, b);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
            gl.bindVertexArray(null);
            return v;
          };
          const ePts = [
            -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,   0.5,-0.5,-0.5,  0.5,-0.5, 0.5,
             0.5,-0.5, 0.5, -0.5,-0.5, 0.5,  -0.5,-0.5, 0.5, -0.5,-0.5,-0.5,
            -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,   0.5, 0.5,-0.5,  0.5, 0.5, 0.5,
             0.5, 0.5, 0.5, -0.5, 0.5, 0.5,  -0.5, 0.5, 0.5, -0.5, 0.5,-0.5,
            -0.5,-0.5,-0.5, -0.5, 0.5,-0.5,   0.5,-0.5,-0.5,  0.5, 0.5,-0.5,
             0.5,-0.5, 0.5,  0.5, 0.5, 0.5,  -0.5,-0.5, 0.5, -0.5, 0.5, 0.5,
          ];
          this.selEdgeVao = mkPosVao(ePts);
          const fPts = [
            -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5,  -0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
             0.5,-0.5,-0.5, -0.5,-0.5,-0.5, -0.5, 0.5,-0.5,   0.5,-0.5,-0.5, -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,
            -0.5,-0.5,-0.5, -0.5,-0.5, 0.5, -0.5, 0.5, 0.5,  -0.5,-0.5,-0.5, -0.5, 0.5, 0.5, -0.5, 0.5,-0.5,
             0.5,-0.5, 0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5,   0.5,-0.5, 0.5,  0.5, 0.5,-0.5,  0.5, 0.5, 0.5,
            -0.5, 0.5, 0.5,  0.5, 0.5, 0.5,  0.5, 0.5,-0.5,  -0.5, 0.5, 0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
            -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5,-0.5, 0.5,  -0.5,-0.5,-0.5,  0.5,-0.5, 0.5, -0.5,-0.5, 0.5,
          ];
          this.selBoxFillVao = mkPosVao(fPts);
          const rPts = [];
          const rSegs = 72;
          for (let i = 0; i <= rSegs; i++) {
            const a = (i / rSegs) * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            rPts.push(ca * 0.87, 0.0, sa * 0.87, ca * 1.0, 0.0, sa * 1.0);
          }
          this.selRingVao = mkPosVao(rPts);
          this.selRingVerts = (rSegs + 1) * 2;
        }

        // 8) 150 `campus-props.js` Hardware-Instanced 3-Tier LOD Vehicles (450-tri Sedan/SUV) & v3 Broadleaf/Conifer Trees
        const propShadVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec3 aPos;
          layout(location = 2) in vec3 aPart;
          layout(location = 3) in vec4 iPosYaw;
          layout(location = 4) in vec4 iColScale;
          uniform mat4 uShadVp;
          uniform mat4 uNormMat;
          uniform float uTime;
          uniform float uWindAmt;
          void main() {
            vec3 p = aPos;
            if (aPart.x > 0.5 && aPart.x < 2.5) {
              float ever = step(1.5, aPart.x);
              float sw = smoothstep(1.5, 4.6, p.y) * mix(1.0, 0.45, ever) * (0.04 + uWindAmt * 0.26);
              float ph = uTime * (1.1 + uWindAmt * 2.4) + iPosYaw.x * 0.45 + iPosYaw.z * 0.31;
              p.x += sin(ph) * sw + uWindAmt * 0.14 * smoothstep(1.5, 4.6, p.y) * mix(1.0, 0.45, ever);
              p.z += cos(ph * 0.87) * sw * 0.7;
            }
            float sc = abs(iColScale.w);
            float sy = (aPart.x < 2.5) ? sc * iColScale.y : sc;
            vec3 ps = vec3(p.x * sc, p.y * sy, p.z * sc);
            float cy = cos(iPosYaw.w), syw = sin(iPosYaw.w);
            vec3 rawW = vec3(ps.x * cy + ps.z * syw, ps.y, -ps.x * syw + ps.z * cy) + iPosYaw.xyz;
            gl_Position = uShadVp * (uNormMat * vec4(rawW, 1.0));
          }`;
        const propShadFs = `#version 300 es
          precision highp float;
          void main() {}`;
        const propShadProg = gl.createProgram();
        gl.attachShader(propShadProg, compile(gl.VERTEX_SHADER, propShadVs));
        gl.attachShader(propShadProg, compile(gl.FRAGMENT_SHADER, propShadFs));
        gl.linkProgram(propShadProg);
        this.propShadProg = propShadProg;
        this.uPropShadVp = gl.getUniformLocation(propShadProg, "uShadVp");
        this.uPropShadNorm = gl.getUniformLocation(propShadProg, "uNormMat");
        this.uPropShadTime = gl.getUniformLocation(propShadProg, "uTime");
        this.uPropShadWind = gl.getUniformLocation(propShadProg, "uWindAmt");

        const propVs = `#version 300 es
          precision highp float;
          layout(location = 0) in vec3 aPos;
          layout(location = 1) in vec3 aNorm;
          layout(location = 2) in vec3 aPart;
          layout(location = 3) in vec4 iPosYaw;
          layout(location = 4) in vec4 iColScale;
          uniform mat4 uVp;
          uniform mat4 uNormMat;
          uniform mat4 uLightVp;
          uniform float uTime;
          uniform float uWindAmt;
          out vec3 vNorm;
          out vec3 vWorldPos;
          out vec3 vRawPos;
          out vec3 vPart;
          out vec4 vColScale;
          out vec4 vShadowCoord;
          void main() {
            vec3 p = aPos;
            if (aPart.x > 0.5 && aPart.x < 2.5) {
              float ever = step(1.5, aPart.x);
              float sw = smoothstep(1.5, 4.6, p.y) * mix(1.0, 0.45, ever) * (0.04 + uWindAmt * 0.26);
              float ph = uTime * (1.1 + uWindAmt * 2.4) + iPosYaw.x * 0.45 + iPosYaw.z * 0.31;
              p.x += sin(ph) * sw + uWindAmt * 0.14 * smoothstep(1.5, 4.6, p.y) * mix(1.0, 0.45, ever);
              p.z += cos(ph * 0.87) * sw * 0.7;
            }
            float sc = abs(iColScale.w);
            float sy = (aPart.x < 2.5) ? sc * iColScale.y : sc;
            vec3 ps = vec3(p.x * sc, p.y * sy, p.z * sc);
            float cy = cos(iPosYaw.w), syw = sin(iPosYaw.w);
            vec3 rawW = vec3(ps.x * cy + ps.z * syw, ps.y, -ps.x * syw + ps.z * cy) + iPosYaw.xyz;
            vec3 rn = normalize(vec3(aNorm.x * cy + aNorm.z * syw, aNorm.y, -aNorm.x * syw + aNorm.z * cy));
            vec4 wp = uNormMat * vec4(rawW, 1.0);
            vRawPos = rawW;
            vWorldPos = wp.xyz;
            vNorm = rn;
            vPart = aPart;
            vColScale = iColScale;
            vShadowCoord = uLightVp * wp;
            gl_Position = uVp * wp;
          }`;
        const propFs = `#version 300 es
          precision highp float;
          in vec3 vNorm;
          in vec3 vWorldPos;
          in vec3 vRawPos;
          in vec3 vPart;
          in vec4 vColScale;
          in vec4 vShadowCoord;
          uniform vec3 uEyePos;
          uniform vec3 uNormCenter;
          uniform float uNormScale;
          uniform vec3 uHemiSky;
          uniform vec3 uHemiGround;
          uniform float uHemiIntensity;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uSunIntensity;
          uniform vec3 uMoonDir;
          uniform float uMoonIntensity;
          uniform float uPhysMode;
          uniform float uExposure;
          uniform float uSaturation;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uSnowCover;
          uniform float uBare;
          uniform float uCarLit;
          uniform float uOuterDim;
          uniform vec3 uFoliageColor;
          uniform vec3 uSkyRefl;
          uniform sampler2D uShadowMap;
          uniform float uShadowOn;
          out vec4 outColor;
          vec3 acesFilmP(vec3 x) {
            return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
          }
          float sampleShadowP(vec4 sc, float ndl) {
            vec3 proj = sc.xyz / max(sc.w, 1e-5) * 0.5 + 0.5;
            if (proj.x <= 0.002 || proj.x >= 0.998 || proj.y <= 0.002 || proj.y >= 0.998 || proj.z <= 0.0 || proj.z >= 0.999) return 1.0;
            float bias = max(0.0019 * (1.0 - ndl), 0.00065);
            float texel = 1.0 / 2048.0;
            float sum = 0.0;
            for (int dx = -1; dx <= 1; dx++) {
              for (int dy = -1; dy <= 1; dy++) {
                float d = texture(uShadowMap, proj.xy + vec2(float(dx), float(dy)) * texel).r;
                sum += (proj.z - bias <= d) ? 1.0 : 0.0;
              }
            }
            return sum / 9.0;
          }
          void main() {
            vec3 n = normalize(vNorm);
            vec3 V = normalize(uEyePos - vWorldPos);
            float pk = vPart.x;
            float shade = vPart.y;
            float emiCode = vPart.z;
            vec3 albedo = vec3(0.5);
            float rough = 0.85;
            float reflMix = 0.0;
            vec3 emis = vec3(0.0);
            bool isOuter = (pk < 2.5) ? (vColScale.z > 0.5) : (vColScale.w < 0.0);
            if (pk < 0.5) {
              albedo = vec3(0.30, 0.24, 0.18);
              rough = 0.92;
            } else if (pk < 2.5) {
              bool ever = pk > 1.5;
              float th = fract(sin(vColScale.x * 12.9898) * 43758.5453);
              vec3 leaf = uFoliageColor * mix(0.85, 1.12, th) * shade * mix(0.92, 1.08, n.y * 0.5 + 0.5);
              if (ever) {
                leaf = mix(vec3(0.10, 0.22, 0.13), uFoliageColor * 0.55, 0.25) * shade * 1.18;
              } else {
                leaf = mix(leaf, vec3(0.40, 0.34, 0.27), uBare * step(0.22, fract(th * 7.3 + 0.19)));
              }
              albedo = leaf;
              rough = 0.90;
            } else if (pk < 3.5) {
              albedo = vColScale.rgb;
              rough = 0.28;
              float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
              reflMix = 0.14 + 0.28 * fres;
            } else if (pk < 4.5) {
              albedo = vec3(0.06, 0.08, 0.11);
              rough = 0.09;
              float fres = pow(1.0 - max(dot(n, V), 0.0), 3.2);
              reflMix = 0.28 + 0.48 * fres;
            } else if (pk < 5.5) {
              albedo = vec3(0.045, 0.045, 0.05);
              rough = 0.90;
            } else if (pk < 6.5) {
              albedo = vec3(0.62, 0.63, 0.66);
              rough = 0.24;
              reflMix = 0.18;
            } else if (pk < 7.5) {
              albedo = vec3(1.0, 0.97, 0.88);
              rough = 0.18;
              emis = vec3(0.95, 0.90, 0.72) * (uCarLit * 0.85);
            } else if (pk < 8.5) {
              albedo = vec3(0.85, 0.06, 0.05);
              rough = 0.22;
              emis = vec3(0.92, 0.05, 0.04) * uCarLit;
            } else {
              albedo = vec3(0.90, 0.90, 0.85);
              rough = 0.55;
            }
            if (uSnowCover > 0.01 && (pk < 3.5)) {
              float nyThr = (pk > 0.5 && pk < 2.5) ? 0.20 : 0.55;
              float sm = uSnowCover * smoothstep(nyThr, 0.85, n.y);
              albedo = mix(albedo, vec3(0.92, 0.95, 0.98), sm * 0.82);
              rough = mix(rough, 0.84, sm * 0.6);
            }
            if (reflMix > 0.005) albedo = mix(albedo, uSkyRefl, clamp(reflMix, 0.0, 0.85));
            vec3 sDir = normalize(uSunDir);
            vec3 mDir = normalize(uMoonDir);
            float dSun = max(dot(n, sDir), 0.0);
            float dMoon = max(dot(n, mDir), 0.0);
            vec3 hemi = mix(uHemiGround, uHemiSky, n.y * 0.5 + 0.5);
            float shininess = mix(128.0, 10.0, clamp(rough, 0.04, 1.0));
            vec3 H = normalize((uSunIntensity >= uMoonIntensity ? sDir : mDir) + V);
            float spec = pow(max(dot(n, H), 0.0), shininess) * (1.0 - clamp(rough, 0.0, 0.96)) * 0.55;
            vec3 lit;
            if (uPhysMode > 0.5) {
              float actNdl = uSunIntensity > 0.04 ? dSun : dMoon;
              float shad = (uShadowOn > 0.5) ? sampleShadowP(vShadowCoord, actNdl) : 1.0;
              vec3 ambT = albedo * hemi * uHemiIntensity;
              vec3 sunT = (albedo * dSun + vec3(spec)) * uSunColor * uSunIntensity * shad;
              vec3 moonT = (albedo * dMoon + vec3(spec * 0.35)) * vec3(0.56, 0.68, 0.92) * uMoonIntensity * shad;
              lit = (ambT + sunT + moonT) * (isOuter ? uOuterDim : 1.0);
              if (pk > 0.5 && pk < 2.5) {
                float yLum = dot(lit, vec3(0.30, 0.59, 0.11));
                float brown = smoothstep(0.0, 0.15, lit.r - lit.g);
                lit = mix(lit, vec3(yLum * 0.52, yLum * 1.22, yLum * 0.45), brown * 0.82 * (1.0 - uBare));
              }
            } else {
              lit = albedo * (hemi * 0.65 + uSunColor * dSun * 0.75) + uSunColor * spec;
            }
            vec3 finalRgb = lit + emis;
            if (uFogDensity > 0.00001) {
              vec3 rawEye = uEyePos / max(uNormScale, 1e-5) + uNormCenter;
              float distM = length(rawEye - vRawPos);
              float fogF = 1.0 - exp(-pow(distM * uFogDensity, 2.0));
              finalRgb = mix(finalRgb, uFogColor, clamp(fogF, 0.0, 0.965));
            }
            if (uPhysMode > 0.5) {
              finalRgb = acesFilmP(max(finalRgb, vec3(0.0)) * uExposure);
              float luma = dot(finalRgb, vec3(0.2126, 0.7152, 0.0722));
              finalRgb = clamp(mix(vec3(luma), finalRgb, uSaturation), 0.0, 1.0);
              finalRgb = pow(finalRgb, vec3(1.0 / 2.2));
            }
            outColor = vec4(finalRgb, 1.0);
          }`;
        const propProg = gl.createProgram();
        gl.attachShader(propProg, compile(gl.VERTEX_SHADER, propVs));
        gl.attachShader(propProg, compile(gl.FRAGMENT_SHADER, propFs));
        gl.linkProgram(propProg);
        this.propProg = propProg;
        this.uPropVp = gl.getUniformLocation(propProg, "uVp");
        this.uPropNormMat = gl.getUniformLocation(propProg, "uNormMat");
        this.uPropLightVp = gl.getUniformLocation(propProg, "uLightVp");
        this.uPropTime = gl.getUniformLocation(propProg, "uTime");
        this.uPropWind = gl.getUniformLocation(propProg, "uWindAmt");
        this.uPropEye = gl.getUniformLocation(propProg, "uEyePos");
        this.uPropNormCenter = gl.getUniformLocation(propProg, "uNormCenter");
        this.uPropNormScale = gl.getUniformLocation(propProg, "uNormScale");
        this.uPropHemiSky = gl.getUniformLocation(propProg, "uHemiSky");
        this.uPropHemiGround = gl.getUniformLocation(propProg, "uHemiGround");
        this.uPropHemiInt = gl.getUniformLocation(propProg, "uHemiIntensity");
        this.uPropSunDir = gl.getUniformLocation(propProg, "uSunDir");
        this.uPropSunCol = gl.getUniformLocation(propProg, "uSunColor");
        this.uPropSunInt = gl.getUniformLocation(propProg, "uSunIntensity");
        this.uPropMoonDir = gl.getUniformLocation(propProg, "uMoonDir");
        this.uPropMoonInt = gl.getUniformLocation(propProg, "uMoonIntensity");
        this.uPropPhysMode = gl.getUniformLocation(propProg, "uPhysMode");
        this.uPropExposure = gl.getUniformLocation(propProg, "uExposure");
        this.uPropSat = gl.getUniformLocation(propProg, "uSaturation");
        this.uPropFogCol = gl.getUniformLocation(propProg, "uFogColor");
        this.uPropFogDens = gl.getUniformLocation(propProg, "uFogDensity");
        this.uPropSnow = gl.getUniformLocation(propProg, "uSnowCover");
        this.uPropBare = gl.getUniformLocation(propProg, "uBare");
        this.uPropCarLit = gl.getUniformLocation(propProg, "uCarLit");
        this.uPropOuterDim = gl.getUniformLocation(propProg, "uOuterDim");
        this.uPropFoliage = gl.getUniformLocation(propProg, "uFoliageColor");
        this.uPropSkyRefl = gl.getUniformLocation(propProg, "uSkyRefl");
        this.uPropShadowMap = gl.getUniformLocation(propProg, "uShadowMap");
        this.uPropShadowOn = gl.getUniformLocation(propProg, "uShadowOn");

        // 9) 150 `UnrealBloomPass` Aligned 4x-MSAA + Half-Res Separable Gaussian Bloom Post-Processing Pipeline
        const bloomQuadVs = `#version 300 es
          precision highp float;
          out vec2 vUv;
          void main() {
            vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
            vUv = p * 0.5 + 0.5;
            gl_Position = vec4(p, 0.0, 1.0);
          }`;
        const bloomBrightFs = `#version 300 es
          precision highp float;
          in vec2 vUv;
          uniform sampler2D uTex;
          uniform float uThresh;
          out vec4 outColor;
          void main() {
            vec3 c = texture(uTex, vUv).rgb;
            float br = max(max(c.r, c.g), max(c.b, dot(c, vec3(0.2126, 0.7152, 0.0722))));
            float soft = clamp((br - uThresh + 0.12) / 0.24, 0.0, 1.0);
            float contrib = max(soft * soft * 0.28, br - uThresh) / max(br, 1e-4);
            outColor = vec4(c * clamp(contrib, 0.0, 1.5), 1.0);
          }`;
        const bloomBlurFs = `#version 300 es
          precision highp float;
          in vec2 vUv;
          uniform sampler2D uTex;
          uniform vec2 uStep;
          out vec4 outColor;
          void main() {
            vec3 s = texture(uTex, vUv).rgb * 0.227027;
            s += (texture(uTex, vUv + uStep * 1.384615).rgb + texture(uTex, vUv - uStep * 1.384615).rgb) * 0.316216;
            s += (texture(uTex, vUv + uStep * 3.230769).rgb + texture(uTex, vUv - uStep * 3.230769).rgb) * 0.070270;
            outColor = vec4(s, 1.0);
          }`;
        const bloomCompFs = `#version 300 es
          precision highp float;
          in vec2 vUv;
          uniform sampler2D uSceneTex;
          uniform sampler2D uBloomTex;
          uniform float uStrength;
          uniform float uFlash;
          out vec4 outColor;
          void main() {
            vec3 base = texture(uSceneTex, vUv).rgb;
            vec3 bloom = texture(uBloomTex, vUv).rgb * uStrength;
            vec3 c = base + bloom * (1.0 - base * 0.35) + vec3(0.78, 0.85, 1.0) * uFlash * 0.36;
            outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
          }`;
        const makePostProg = (fsCode) => {
          const p = gl.createProgram();
          gl.attachShader(p, compile(gl.VERTEX_SHADER, bloomQuadVs));
          gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsCode));
          gl.linkProgram(p);
          return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
        };
        this.bloomBrightProg = makePostProg(bloomBrightFs);
        this.bloomBlurProg = makePostProg(bloomBlurFs);
        this.bloomCompProg = makePostProg(bloomCompFs);
        if (this.bloomBrightProg && this.bloomBlurProg && this.bloomCompProg) {
          this.uBloomBrTex = gl.getUniformLocation(this.bloomBrightProg, "uTex");
          this.uBloomBrThresh = gl.getUniformLocation(this.bloomBrightProg, "uThresh");
          this.uBloomBlTex = gl.getUniformLocation(this.bloomBlurProg, "uTex");
          this.uBloomBlStep = gl.getUniformLocation(this.bloomBlurProg, "uStep");
          this.uBloomCpScene = gl.getUniformLocation(this.bloomCompProg, "uSceneTex");
          this.uBloomCpBloom = gl.getUniformLocation(this.bloomCompProg, "uBloomTex");
          this.uBloomCpStr = gl.getUniformLocation(this.bloomCompProg, "uStrength");
          this.uBloomCpFlash = gl.getUniformLocation(this.bloomCompProg, "uFlash");
        }
        this.bloomW = 0;
        this.bloomH = 0;
      }
      _ensureBloomTargets(w, h) {
        const gl = this.gl;
        if (!gl || !this.bloomBrightProg || !this.bloomBlurProg || !this.bloomCompProg || w < 4 || h < 4) return false;
        if (this.bloomW === w && this.bloomH === h && this.bloomReady) return true;
        const cleanup = () => {
          if (this.bloomMsaaFbo) gl.deleteFramebuffer(this.bloomMsaaFbo);
          if (this.bloomColorRb) gl.deleteRenderbuffer(this.bloomColorRb);
          if (this.bloomDepthRb) gl.deleteRenderbuffer(this.bloomDepthRb);
          if (this.bloomResolveFbo) gl.deleteFramebuffer(this.bloomResolveFbo);
          if (this.bloomSceneTex) gl.deleteTexture(this.bloomSceneTex);
          if (this.bloomPingFbo) gl.deleteFramebuffer(this.bloomPingFbo);
          if (this.bloomPingTex) gl.deleteTexture(this.bloomPingTex);
          if (this.bloomPongFbo) gl.deleteFramebuffer(this.bloomPongFbo);
          if (this.bloomPongTex) gl.deleteTexture(this.bloomPongTex);
        };
        cleanup();
        this.bloomReady = false;
        try {
          const samples = Math.min(4, Number(gl.getParameter(gl.MAX_SAMPLES)) || 0);
          const mkTexFbo = (tw, th) => {
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
            return { tex, fbo, ok };
          };
          const resT = mkTexFbo(w, h);
          const bw = Math.max(2, w >> 1), bh = Math.max(2, h >> 1);
          const pingT = mkTexFbo(bw, bh);
          const pongT = mkTexFbo(bw, bh);
          this.bloomResolveFbo = resT.fbo; this.bloomSceneTex = resT.tex;
          this.bloomPingFbo = pingT.fbo; this.bloomPingTex = pingT.tex;
          this.bloomPongFbo = pongT.fbo; this.bloomPongTex = pongT.tex;
          this.bloomMsaaFbo = gl.createFramebuffer();
          gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomMsaaFbo);
          this.bloomColorRb = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, this.bloomColorRb);
          if (samples >= 2) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
          else gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.bloomColorRb);
          this.bloomDepthRb = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, this.bloomDepthRb);
          if (samples >= 2) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
          else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.bloomDepthRb);
          const msaaOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.bindRenderbuffer(gl.RENDERBUFFER, null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          if (!resT.ok || !pingT.ok || !pongT.ok || !msaaOk) { cleanup(); return false; }
          this.bloomW = w; this.bloomH = h; this.bloomHalfW = bw; this.bloomHalfH = bh;
          this.bloomReady = true;
          return true;
        } catch (_) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          return false;
        }
      }
      _runBloomPostPass(w, h, strength = 0.14, thresh = 0.90, flash = 0.0) {
        const gl = this.gl;
        if (!this.bloomReady) return;
        const bw = this.bloomHalfW, bh = this.bloomHalfH;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.bloomMsaaFbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.bloomResolveFbo);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);
        gl.bindVertexArray(this.skyVao);

        // 1) Half-res bright pass
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomPingFbo);
        gl.viewport(0, 0, bw, bh);
        gl.useProgram(this.bloomBrightProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomSceneTex);
        gl.uniform1i(this.uBloomBrTex, 0);
        gl.uniform1f(this.uBloomBrThresh, thresh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // 2) Separable Gaussian Blur H & V
        gl.useProgram(this.bloomBlurProg);
        gl.uniform1i(this.uBloomBlTex, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomPongFbo);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomPingTex);
        gl.uniform2f(this.uBloomBlStep, 1.0 / bw, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomPingFbo);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomPongTex);
        gl.uniform2f(this.uBloomBlStep, 0.0, 1.0 / bh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // 3) Composite onto canvas (+ 150 grade.uniforms.uFlash electric-blue storm sheet flash)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, w, h);
        gl.useProgram(this.bloomCompProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomSceneTex);
        gl.uniform1i(this.uBloomCpScene, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.bloomPingTex);
        gl.uniform1i(this.uBloomCpBloom, 1);
        gl.uniform1f(this.uBloomCpStr, strength);
        if (this.uBloomCpFlash) gl.uniform1f(this.uBloomCpFlash, flash);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.activeTexture(gl.TEXTURE0);
        gl.depthMask(true);
      }
      setMaxLru(n) { this.maxLru = Math.max(1, n || 3); }
      async loadSplat(url, opts = {}) {
        if (!this.gl || !url) return null;
        const onProgress = typeof opts?.onProgress === "function" ? opts.onProgress : null;
        const cacheKey = `splat:${url}`;
        if (this.lruCache.has(cacheKey)) {
          const e = this.lruCache.get(cacheKey);
          this.lruCache.delete(cacheKey);
          this.lruCache.set(cacheKey, e);
          this.activeKey = cacheKey;
          if (onProgress) onProgress(0.92, "正在构建交互索引…");
          return e;
        }
        const pill = document.getElementById("loadingPill");
        const customLoaderActive = Boolean(typeof gtLoaderState !== "undefined" && gtLoaderState.active);
        if (pill && !customLoaderActive) {
          pill.style.display = "block";
          pill.textContent = `正在流式加载 3DGS 高斯泼溅实景 (${url.split("/").pop()})...`;
        }
        try {
          const buf = await this._fetchBufferWithProgress(url, onProgress);
          if (onProgress) onProgress(0.84, "正在解析几何与材质…");
          const entry = this._parseAndUploadSplat(buf, url);
          if (onProgress) onProgress(0.94, "正在构建交互索引…");
          this.lruCache.set(cacheKey, entry);
          this.activeKey = cacheKey;
          return entry;
        } finally {
          if (pill) pill.style.display = "none";
        }
      }
      _parseAndUploadSplat(buf, url) {
        const gl = this.gl;
        const count = Math.floor(buf.byteLength / 32);
        if (count <= 0) throw new Error("空的 .splat 文件");
        const dv = new DataView(buf);
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < count; i++) {
          const off = i * 32;
          const x = dv.getFloat32(off, true);
          const y = dv.getFloat32(off + 4, true);
          const z = dv.getFloat32(off + 8, true);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        }
        if (!Number.isFinite(minX)) { minX = minY = minZ = -1; maxX = maxY = maxZ = 1; }
        const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
        const maxSpan = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
        const normScale = 6.2 / maxSpan;
        const instData = new Float32Array(count * 10);
        let outIdx = 0;
        for (let i = 0; i < count; i++) {
          const off = i * 32;
          const x = (dv.getFloat32(off, true) - cx) * normScale;
          const y = (dv.getFloat32(off + 4, true) - cy) * normScale;
          const z = (dv.getFloat32(off + 8, true) - cz) * normScale;
          const sx = Math.abs(dv.getFloat32(off + 12, true)) * normScale;
          const sy = Math.abs(dv.getFloat32(off + 16, true)) * normScale;
          const sz = Math.abs(dv.getFloat32(off + 20, true)) * normScale;
          const r = dv.getUint8(off + 24) / 255;
          const g = dv.getUint8(off + 25) / 255;
          const b = dv.getUint8(off + 26) / 255;
          const a = dv.getUint8(off + 27) / 255;
          if (a < 0.015 || !Number.isFinite(x)) continue;
          const base = outIdx * 10;
          instData[base] = x; instData[base + 1] = y; instData[base + 2] = z;
          instData[base + 3] = sx; instData[base + 4] = sy; instData[base + 5] = sz;
          instData[base + 6] = r; instData[base + 7] = g; instData[base + 8] = b; instData[base + 9] = a;
          outIdx++;
        }
        const validCount = Math.max(1, outIdx);
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.splatQuadBuf);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(0, 0);

        const instBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
        gl.bufferData(gl.ARRAY_BUFFER, instData.subarray(0, validCount * 10), gl.STATIC_DRAW);
        const stride = 40;
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
        gl.vertexAttribDivisor(1, 1);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 12);
        gl.vertexAttribDivisor(2, 1);
        gl.enableVertexAttribArray(3);
        gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 24);
        gl.vertexAttribDivisor(3, 1);
        gl.bindVertexArray(null);

        const normMinY = (minY - cy) * normScale;
        const normRadius = Math.max(Math.max((maxX - minX) * normScale, (maxZ - minZ) * normScale) * 0.5, 2.2);
        return { isSplat: true, vao, instBuf, splatCount: validCount, draws: [], buildings: [], hasPipes: false, url, normMinY, normRadius };
      }
      _mat4Identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
      _mat4FromTRS(t, r, s) {
        const [x, y, z, w] = r || [0,0,0,1], [sx, sy, sz] = s || [1,1,1], [tx, ty, tz] = t || [0,0,0];
        const x2 = x + x, y2 = y + y, z2 = z + z;
        const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
        const wx = w * x2, wy = w * y2, wz = w * z2;
        return new Float32Array([
          (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
          (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
          (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
          tx, ty, tz, 1,
        ]);
      }
      async _ensureMeshoptDecoder() {
        if (this._meshoptDecoder) return this._meshoptDecoder;
        const mod = await import("./vendor/meshopt_decoder.js");
        const dec = mod.MeshoptDecoder || mod.default;
        if (dec?.ready) await dec.ready;
        this._meshoptDecoder = dec;
        return dec;
      }
      _readAccessor(gltf, decodedViews, accIdx, forceFloat = false) {
        const acc = gltf.accessors[accIdx], bv = gltf.bufferViews[acc.bufferView];
        const viewU8 = decodedViews[acc.bufferView];
        const accOffset = acc.byteOffset || 0;
        const numComp = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 })[acc.type] || 1;
        const compType = acc.componentType;
        const compBytes = (compType === 5126 || compType === 5125) ? 4 : (compType === 5123 || compType === 5122) ? 2 : 1;
        const stride = bv.byteStride || (numComp * compBytes), count = acc.count;
        const dv = new DataView(viewU8.buffer, viewU8.byteOffset + accOffset, viewU8.byteLength - accOffset);
        const readVal = (off) => {
          if (compType === 5126) return dv.getFloat32(off, true);
          if (compType === 5125) return dv.getUint32(off, true);
          if (compType === 5123) return dv.getUint16(off, true);
          if (compType === 5122) return dv.getInt16(off, true);
          if (compType === 5121) return dv.getUint8(off);
          return dv.getInt8(off);
        };
        if (forceFloat) {
          if (compType === 5126 && !acc.normalized && stride === numComp * 4 && ((viewU8.byteOffset + accOffset) % 4 === 0)) {
            return new Float32Array(viewU8.buffer, viewU8.byteOffset + accOffset, count * numComp);
          }
          const out = new Float32Array(count * numComp);
          const norm = Boolean(acc.normalized);
          for (let i = 0; i < count; i++) {
            const base = i * stride;
            for (let c = 0; c < numComp; c++) {
              let v = readVal(base + c * compBytes);
              if (norm) {
                if (compType === 5120) v = Math.max(v / 127.0, -1.0);
                else if (compType === 5121) v = v / 255.0;
                else if (compType === 5122) v = Math.max(v / 32767.0, -1.0);
                else if (compType === 5123) v = v / 65535.0;
              }
              out[i * numComp + c] = v;
            }
          }
          return out;
        }
        const Ctor = compType === 5125 ? Uint32Array : compType === 5123 ? Uint16Array : Uint8Array;
        if (stride === numComp * compBytes && ((viewU8.byteOffset + accOffset) % compBytes === 0)) {
          return new Ctor(viewU8.buffer, viewU8.byteOffset + accOffset, count * numComp);
        }
        const out = new Ctor(count * numComp);
        for (let i = 0; i < count; i++) {
          const base = i * stride;
          for (let c = 0; c < numComp; c++) out[i * numComp + c] = readVal(base + c * compBytes);
        }
        return out;
      }
      async _fetchBufferWithProgress(url, onProgress = null, fetcher = fetch) {
        const resp = await fetcher(url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const total = Number(resp.headers.get("Content-Length")) || 0;
        if (!resp.body || typeof resp.body.getReader !== "function") {
          const buf = await resp.arrayBuffer();
          if (onProgress) onProgress(0.72, "正在解析几何与材质…");
          return buf;
        }
        const reader = resp.body.getReader();
        const chunks = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            if (onProgress) {
              const frac = total > 0
                ? Math.min(0.72, 0.05 + (received / total) * 0.67)
                : Math.min(0.68, 0.06 + (1 - Math.exp(-received / (4.5 * 1024 * 1024))) * 0.62);
              onProgress(frac, "正在读取模型…");
            }
          }
        }
        const out = new Uint8Array(received);
        let offset = 0;
        for (const ch of chunks) {
          out.set(ch, offset);
          offset += ch.byteLength;
        }
        if (onProgress) onProgress(0.74, "正在解析几何与材质…");
        return out.buffer;
      }
      async loadGlb(url, opts = {}) {
        if (!this.gl || !url) return null;
        const onProgress = typeof opts?.onProgress === "function" ? opts.onProgress : null;
        if (this.lruCache.has(url)) {
          const e = this.lruCache.get(url);
          this.lruCache.delete(url);
          this.lruCache.set(url, e);
          this.activeKey = url;
          if (onProgress) onProgress(0.92, "正在构建交互索引…");
          return e;
        }
        if (/^procedural:\/\//i.test(url)) {
          const pEntry = this.buildProceduralPlantFallback(url, opts);
          this.lruCache.set(url, pEntry);
          this.activeKey = url;
          if (onProgress) onProgress(0.96, "已构建程序化等效机房…");
          return pEntry;
        }
        const pill = document.getElementById("loadingPill");
        const customLoaderActive = Boolean(typeof gtLoaderState !== "undefined" && gtLoaderState.active);
        if (pill && !customLoaderActive) {
          pill.style.display = "block";
          pill.textContent = `正在加载 GLB 三维模型 (${url.split("/").pop()})...`;
        }
        try {
          const fetcher = typeof opts?.fetcher === "function" ? opts.fetcher : fetch;
          const buf = await this._fetchBufferWithProgress(url, onProgress, fetcher);
          const jsonLen = new DataView(buf).getUint32(12, true);
          const headerPeek = new TextDecoder("utf-8").decode(new Uint8Array(buf, 20, jsonLen));
          if (onProgress) onProgress(0.80, "正在解析几何与材质…");
          const meshopt = headerPeek.includes("EXT_meshopt_compression") ? await this._ensureMeshoptDecoder() : null;
          if (onProgress) onProgress(0.86, "正在解析几何与材质…");
          const entry = this._parseAndUpload(buf, url, meshopt, JSON.parse(headerPeek));
          if (onProgress) onProgress(0.92, "正在构建交互索引…");
          this.lruCache.set(url, entry);
          this.activeKey = url;
          return entry;
        } catch (err) {
          if (opts?.allowProceduralFallback !== false && (/plant|chiller|basement/i.test(url) || opts?.allowProceduralFallback || opts?.sceneSpec?.plantEnv)) {
            console.warn("[procedural.js fallback] GLB unavailable, generating contract-driven equivalent plant:", err?.message || err);
            const pEntry = this.buildProceduralPlantFallback(url, opts);
            this.lruCache.set(url, pEntry);
            this.activeKey = url;
            return pEntry;
          }
          throw err;
        } finally {
          if (pill) pill.style.display = "none";
        }
      }
      // 150 `procedural.js` Aligned Zero-Hardcoding Contract-Driven Equivalent Plant Room Fallback
      buildProceduralPlantFallback(url = "procedural://chiller-plant", opts = {}) {
        const gl = this.gl;
        const layoutSpec = opts?.sceneSpec?.plantEnv?.proceduralLayout || null;
        const rawBinds = Array.isArray(opts?.objectBindings) ? opts.objectBindings : [];
        let EQUIP_SPECS = Array.isArray(layoutSpec?.equipment) && layoutSpec.equipment.length ? layoutSpec.equipment : null;
        if (!EQUIP_SPECS) {
          const roleDefaults = {
            heat_pump_units: ["module", [2.4, 1.5, 1.3], [0.20, 0.56, 0.76, 1.0]],
            circulation_pumps: ["pump", [0.8, 0.8, 1.3], [0.20, 0.62, 0.36, 1.0]],
            cooling_tower_fans: ["cooling", [2.8, 2.6, 2.2], [0.32, 0.46, 0.76, 1.0]],
            plc_controllers: ["header", [1.8, 1.5, 0.8], [0.46, 0.52, 0.60, 1.0]],
          };
          const srcItems = rawBinds.length
            ? rawBinds
            : Array.from({ length: 6 }, (_, i) => ({ nodeName: `UNIT_${i + 1}`, label: `${i + 1}# 机组`, hmiRole: i < 3 ? "heat_pump_units" : "circulation_pumps" }));
          const cols = Math.max(2, Math.ceil(Math.sqrt(srcItems.length)));
          EQUIP_SPECS = srcItems.map((b, i) => {
            const [cat, sz, col] = roleDefaults[b.hmiRole] || ["chiller", [2.2, 2.0, 3.2], [0.16, 0.52, 0.68, 1.0]];
            const gx = ((i % cols) - (cols - 1) * 0.5) * 4.4;
            const gz = (Math.floor(i / cols) - 1.0) * 4.8;
            return [b.nodeName || `EQ_${i + 1}`, b.label || b.nodeName || `设备 ${i + 1}`, cat, [gx, sz[1] * 0.5, gz], sz, col];
          });
        }
        const b6 = Array.isArray(layoutSpec?.bounds) && layoutSpec.bounds.length === 6 ? layoutSpec.bounds : null;
        let minX = b6 ? b6[0] : -14.0, minY = b6 ? b6[1] : 0.0, minZ = b6 ? b6[2] : -16.0;
        let maxX = b6 ? b6[3] : 14.0, maxY = b6 ? b6[4] : 10.0, maxZ = b6 ? b6[5] : 16.0;
        if (!b6) {
          for (const [, , , p, sz] of EQUIP_SPECS) {
            minX = Math.min(minX, p[0] - sz[0]); maxX = Math.max(maxX, p[0] + sz[0]);
            maxY = Math.max(maxY, p[1] + sz[1]);
            minZ = Math.min(minZ, p[2] - sz[2]); maxZ = Math.max(maxZ, p[2] + sz[2]);
          }
        }
        const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
        const s = 6.2 / Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
        const normMat = new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -cy * s, -cz * s, 1]);
        const normTransform = { cx, cy, cz, s, normMat, minX, maxX, minY, maxY, minZ, maxZ };
        const draws = [], buildings = [];
        let totalTris = 0;
        const pushBuilt = (mb, props) => {
          const d = mb.upload(gl, this, normMat, props);
          if (!d) return null;
          d.origBaseColor = d.baseColor.slice();
          d.rawMatColor = d.baseColor.slice();
          d.world = this._mat4Identity();
          d.normWorld = normMat;
          draws.push(d);
          totalTris += Math.floor((d.idxCount || 0) / 3);
          return d;
        };
        EQUIP_SPECS.forEach(([key, shortName, cat, pos, sz, col], idx) => {
          const [px, py, pz] = pos, [sx, sy, szz] = sz;
          const mb = this._createMeshBuilder();
          mb.addBox(px, py - sy * 0.42, pz, sx * 0.96, sy * 0.16, szz * 0.96); // plinth
          if (cat === "chiller" || cat === "boiler" || cat === "header") {
            mb.addBox(px, py + sy * 0.04, pz, sx * 0.84, sy * 0.66, szz * 0.88);
            mb.addBox(px + sx * 0.34, py + sy * 0.12, pz, sx * 0.22, sy * 0.42, szz * 0.36);
          } else {
            mb.addBox(px, py + sy * 0.02, pz, sx * 0.88, sy * 0.76, szz * 0.88);
          }
          pushBuilt(mb, { baseColor: col, roughness: 0.38, nodeName: key, equipKey: key, rawName: key });
          // Status LED
          const ledMb = this._createMeshBuilder();
          ledMb.addCylinderY(px, py + sy * 0.46, pz, 0.07, 0.07, 0.08, 8, true);
          pushBuilt(ledMb, { baseColor: [0.24, 0.81, 0.42, 1], roughness: 0.25, nodeName: key, equipKey: key, rawName: `${key}_status_led_1`, isStatusLedMat: true, ledUnitIdx: idx % 9 });
          // Spinning fan for modules & cooling towers
          if (cat === "module" || cat === "cooling") {
            const fanMb = this._createMeshBuilder();
            const fy = py + sy * 0.49;
            for (let b = 0; b < 4; b++) {
              const a = (b / 4) * Math.PI * 2;
              fanMb.addBox(px + Math.cos(a) * 0.34, fy, pz + Math.sin(a) * 0.34, 0.56, 0.03, 0.14);
            }
            const fd = pushBuilt(fanMb, { baseColor: [0.82, 0.88, 0.94, 1], roughness: 0.32, nodeName: key, equipKey: key, rawName: `${key}_spin_fan`, fanSlotKey: `proc_fan_${idx}`, fanUnitIdx: idx % 9 });
            if (fd) fd.fanPivot = [(px - cx) * s, (fy - cy) * s, (pz - cz) * s];
          }
          // Swing gauge needle for chiller & headers
          if (cat === "chiller" || cat === "header") {
            const gMb = this._createMeshBuilder();
            const gx = px + sx * 0.46, gy = py + sy * 0.22, gz = pz;
            gMb.addBox(gx + 0.02, gy + 0.08, gz, 0.02, 0.16, 0.02);
            const gd = pushBuilt(gMb, { baseColor: [0.95, 0.26, 0.22, 1], roughness: 0.30, nodeName: key, equipKey: key, rawName: `${key}_swing_gauge`, gaugeSlotKey: `proc_gauge_${idx}`, chillerUnitIdx: 0 });
            if (gd) { gd.gaugePivot = [(gx - cx) * s, (gy - cy) * s, (gz - cz) * s]; gd.gaugeAxis = [1, 0, 0]; }
          }
          const rawMin = [px - sx * 0.5, py - sy * 0.5, pz - szz * 0.5], rawMax = [px + sx * 0.5, py + sy * 0.5, pz + szz * 0.5];
          buildings.push({
            nodeName: key, name: shortName, isCampusBldg: false,
            rawMin, rawMax,
            min: [(rawMin[0] - cx) * s, (rawMin[1] - cy) * s, (rawMin[2] - cz) * s],
            max: [(rawMax[0] - cx) * s, (rawMax[1] - cy) * s, (rawMax[2] - cz) * s],
            subBoxes: [], hex: "#22d3ee", hint: `● 程序化等效设备 · ${shortName}`,
          });
        });
        // Procedural main supply/return pipes from `plantEnv.proceduralLayout.pipes` (or auto-derived header loop)
        const PIPE_RUNS = Array.isArray(layoutSpec?.pipes) && layoutSpec.pipes.length
          ? layoutSpec.pipes
          : (EQUIP_SPECS.length >= 2
            ? [["MAIN-SUP", "#3E7CA6", "chw_supply", [[EQUIP_SPECS[0][3][0], 2.2, EQUIP_SPECS[0][3][2]], [EQUIP_SPECS[1][3][0], 2.2, EQUIP_SPECS[1][3][2]]]]]
            : []);
        for (const [pName, pHex, pMed, pts] of PIPE_RUNS) {
          const pPos = [], pNorm = [], pUv = [], pIdx = [];
          let uAcc = 0;
          const R = 0.11, segs = 10;
          for (let si = 0; si < pts.length - 1; si++) {
            const A = pts[si], B = pts[si + 1];
            const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
            const len = Math.hypot(dx, dy, dz) || 1;
            const tx = dx / len, ty = dy / len, tz = dz / len;
            let ux = Math.abs(ty) < 0.9 ? 0 : 1, uy = Math.abs(ty) < 0.9 ? 1 : 0, uz = 0;
            let vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
            const vl = Math.hypot(vx, vy, vz) || 1; vx /= vl; vy /= vl; vz /= vl;
            ux = vy * tz - vz * ty; uy = vz * tx - vx * tz; uz = vx * ty - vy * tx;
            const b0 = pPos.length / 3;
            for (let ring = 0; ring <= 4; ring++) {
              const t = ring / 4;
              const rx = A[0] + dx * t, ry = A[1] + dy * t, rz = A[2] + dz * t;
              for (let k = 0; k < segs; k++) {
                const ang = (k / segs) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
                const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
                pPos.push(rx + nx * R, ry + ny * R, rz + nz * R);
                pNorm.push(nx, ny, nz);
                pUv.push(uAcc + len * t, k / segs);
              }
            }
            for (let ring = 0; ring < 4; ring++) {
              for (let k = 0; k < segs; k++) {
                const k1 = (k + 1) % segs;
                const i0 = b0 + ring * segs + k, i1 = b0 + ring * segs + k1;
                const i2 = b0 + (ring + 1) * segs + k1, i3 = b0 + (ring + 1) * segs + k;
                pIdx.push(i0, i1, i2, i0, i2, i3);
              }
            }
            uAcc += len;
          }
          const posArr = new Float32Array(pPos), normArr = new Float32Array(pNorm), uvArr = new Float32Array(pUv), idxArr = new Uint16Array(pIdx);
          const arcInfo = this._enrichPipePrimitive(posArr, uvArr, true);
          const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
          const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(this.aPos); gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 0, 0);
          const nb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nb); gl.bufferData(gl.ARRAY_BUFFER, normArr, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(this.aNorm); gl.vertexAttribPointer(this.aNorm, 3, gl.FLOAT, false, 0, 0);
          const ub = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.bufferData(gl.ARRAY_BUFFER, uvArr, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(this.aUv); gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0);
          if (arcInfo) {
            const ab = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ab); gl.bufferData(gl.ARRAY_BUFFER, arcInfo.arcAxisArr, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
            const tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, arcInfo.tanArr, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);
          }
          const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);
          gl.bindVertexArray(null);
          const rgb = this._hexToRgb01(pHex, [0.3, 0.5, 0.7]);
          draws.push({
            vao, idxBuf: ib, idxCount: idxArr.length, idxType: gl.UNSIGNED_SHORT,
            baseColor: [rgb[0], rgb[1], rgb[2], 1], origBaseColor: [rgb[0], rgb[1], rgb[2], 1], rawMatColor: [rgb[0], rgb[1], rgb[2], 1],
            roughness: 0.42, emissive: [0, 0, 0], world: this._mat4Identity(), normWorld: normMat,
            nodeName: `${pName}_pipe`, rawName: `${pName}_pipe`, isPipeBranch: true, pipeBranchName: pName,
            pipeMedium: pMed.includes("return") ? "return" : "supply", pipeMediumKey: pMed,
            flowMode: 1, pipeLen: uAcc, pipeUnitIdx: -1,
            hasPipeArc: Boolean(arcInfo), pipePeriod: arcInfo ? arcInfo.pipePeriod : 1.2, pipeChev: arcInfo ? arcInfo.pipeChev : null,
          });
          totalTris += idxArr.length / 3;
        }
        return {
          isProceduralFallback: true, draws, proceduralDraws: [], buildings, totalTris: Math.round(totalTris),
          hasPipes: true, normMinY: (minY - cy) * s, normRadius: 3.1, normTransform,
        };
      }
      setLoaderNormHintFromBounds(bounds6) {
        if (!Array.isArray(bounds6) || bounds6.length < 6) return;
        const [minX, minY, minZ, maxX, maxY, maxZ] = bounds6.map(Number);
        const cx = (minX + maxX) * 0.5 || 0, cy = (minY + maxY) * 0.5 || 0, cz = (minZ + maxZ) * 0.5 || 0;
        const s = 6.2 / Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
        const normMat = new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -cx * s, -cy * s, -cz * s, 1]);
        this.loaderNormHint = { cx, cy, cz, s, normMat, minX, maxX, minY, maxY, minZ, maxZ };
      }
      hasCampusLineArtForActive(sourceKey) {
        return Boolean(this.activeLineArt && (!sourceKey || this.activeLineArt.sourceKey === sourceKey));
      }
      async loadCampusLineArtUrl(url, focusKeys = new Set()) {
        if (!this.gl || !url) return null;
        if (!this.lineArtJsonCache) this.lineArtJsonCache = new Map();
        let raw = this.lineArtJsonCache.get(url);
        if (!raw) {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`LineArt HTTP ${resp.status}`);
          raw = await resp.json();
          this.lineArtJsonCache.set(url, raw);
        }
        return this.uploadCampusLineArtData(url, raw, focusKeys);
      }
      uploadCampusLineArtData(sourceKey, data, focusKeys = new Set()) {
        const gl = this.gl;
        if (!gl || !data) return null;
        const bounds = Array.isArray(data.bounds) && data.bounds.length >= 4 ? data.bounds : [-90, -90, 90, 90];
        const cx = (bounds[0] + bounds[2]) * 0.5;
        const cz = (bounds[1] + bounds[3]) * 0.5;
        const R = Math.hypot(bounds[2] - bounds[0], bounds[3] - bounds[1]) * 0.52 || 120.0;
        const pos = [];
        const info = [];
        const bldgRanges = [];
        const pushSeg = (ax, ay, az, bx, by, bz, kind, ord, start, isKey) => {
          pos.push(ax, ay, az, bx, by, bz);
          info.push(kind, ord, start, isKey, kind, ord, start, isKey);
        };
        const radOrd = (x, z, w = 0) => Math.min(1.0, (Math.hypot(x - cx, z - cz) / R) * 0.92 + w);

        // KIND 0: 10m ground reference grid
        for (let g = -260; g <= 260; g += 10) {
          pushSeg(cx - 260, 0.01, cz + g, cx + 260, 0.01, cz + g, 0, 0, 0, 0);
          pushSeg(cx + g, 0.01, cz - 260, cx + g, 0.01, cz + 260, 0, 0, 0, 0);
        }
        // KIND 1: radial site wavefront (boundary, roads, lots, stalls, beds, hexagonal tree rings)
        const site = data.site || {};
        const addPlanList = (arr, y, w) => {
          if (!Array.isArray(arr) || !arr.length) return;
          if (Array.isArray(arr[0])) {
            for (const s of arr) {
              const ord = radOrd((s[0] + s[2]) * 0.5, (s[1] + s[3]) * 0.5, w);
              pushSeg(s[0], y, s[1], s[2], y, s[3], 1, ord, 0, 0);
            }
          } else {
            for (let j = 0; j + 3 < arr.length; j += 4) {
              const x1 = arr[j], z1 = arr[j + 1], x2 = arr[j + 2], z2 = arr[j + 3];
              const ord = radOrd((x1 + x2) * 0.5, (z1 + z2) * 0.5, w);
              pushSeg(x1, y, z1, x2, y, z2, 1, ord, 0, 0);
            }
          }
        };
        addPlanList(site.boundary, 0.02, 0.00);
        addPlanList(site.roads, 0.05, 0.02);
        addPlanList(site.lots, 0.06, 0.04);
        addPlanList(site.stalls, 0.07, 0.06);
        addPlanList(site.beds, 0.04, 0.05);
        for (const t of site.trees || []) {
          if (!Array.isArray(t) || t.length < 2) continue;
          const tx = t[0], tz = t[1], tr = 1.4, ord = radOrd(tx, tz, 0.07);
          for (let k = 0; k < 6; k++) {
            const a0 = (k / 6) * Math.PI * 2, a1 = ((k + 1) / 6) * Math.PI * 2;
            pushSeg(tx + Math.cos(a0) * tr, 0.05, tz + Math.sin(a0) * tr, tx + Math.cos(a1) * tr, 0.05, tz + Math.sin(a1) * tr, 1, ord, 0, 0);
          }
        }

        // KIND 2 (footprint) & KIND 3 (telescoping floor rings + vertical edges), sorted radially with focus building last
        const matchFocus = (b) => focusKeys.has(String(b.id || "")) || focusKeys.has(String(b.name || ""));
        const rawBldgs = Array.isArray(data.buildings) ? data.buildings.slice() : [];
        const anyMatched = rawBldgs.some(matchFocus);
        rawBldgs.sort((a, b) => {
          const ak = anyMatched && matchFocus(a) ? 1 : 0;
          const bk = anyMatched && matchFocus(b) ? 1 : 0;
          const ad = Math.hypot((a.c?.[0] || 0) - cx, (a.c?.[1] || 0) - cz);
          const bd = Math.hypot((b.c?.[0] || 0) - cx, (b.c?.[1] || 0) - cz);
          return (ak ? 1e6 : ad) - (bk ? 1e6 : bd);
        });
        const N = Math.max(1, rawBldgs.length);
        const riseDur = 3.5 / N;
        rawBldgs.forEach((b, i) => {
          const start = i / N;
          const isKey = (anyMatched ? matchFocus(b) : i === N - 1) ? 1 : 0;
          const bOrd = radOrd(b.c?.[0] ?? cx, b.c?.[1] ?? cz, 0);
          const v0 = info.length / 4;
          (b.rings || []).forEach((ring, ri) => {
            const kind = ri === 0 ? 2 : 3;
            const ry = Number(ring.y) || 0;
            const rSegs = ring.segs || [];
            if (Array.isArray(rSegs[0])) {
              for (const s of rSegs) {
                pushSeg(s[0], ry, s[1], s[2], ry, s[3], kind, bOrd, start, isKey);
              }
            } else {
              for (let j = 0; j + 3 < rSegs.length; j += 4) {
                pushSeg(rSegs[j], ry, rSegs[j + 1], rSegs[j + 2], ry, rSegs[j + 3], kind, bOrd, start, isKey);
              }
            }
          });
          const bVerts = b.verts || [];
          if (Array.isArray(bVerts[0])) {
            for (const v of bVerts) {
              pushSeg(v[0], v[1], v[3], v[0], v[2], v[3], 3, bOrd, start, isKey);
            }
          } else {
            for (let j = 0; j + 3 < bVerts.length; j += 4) {
              pushSeg(bVerts[j], bVerts[j + 2], bVerts[j + 1], bVerts[j], bVerts[j + 3], bVerts[j + 1], 3, bOrd, start, isKey);
            }
          }
          const v1 = info.length / 4;
          bldgRanges.push({ id: String(b.id || ""), name: String(b.name || ""), v0, v1 });
        });

        if (this.activeLineArt) {
          gl.deleteBuffer(this.activeLineArt.posBuf);
          gl.deleteBuffer(this.activeLineArt.infoBuf);
          gl.deleteVertexArray(this.activeLineArt.vao);
        }
        const posArr = new Float32Array(pos);
        const infoArr = new Float32Array(info);
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        const posBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        const infoBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, infoBuf);
        gl.bufferData(gl.ARRAY_BUFFER, infoArr, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(null);

        this.activeLineArt = {
          sourceKey,
          vao,
          posBuf,
          infoBuf,
          infoArr,
          bldgRanges,
          vertCount: posArr.length / 3,
          center: [cx, cz],
          riseDur,
        };
        return this.activeLineArt;
      }
      retagCampusLineArtFocusKeys(focusKeys = new Set()) {
        const la = this.activeLineArt;
        const gl = this.gl;
        if (!la || !gl || !la.bldgRanges?.length) return;
        let hitAny = false;
        for (const r of la.bldgRanges) {
          if (focusKeys.has(r.id) || focusKeys.has(r.name)) { hitAny = true; break; }
        }
        if (!hitAny) return;
        for (const r of la.bldgRanges) {
          const flag = (focusKeys.has(r.id) || focusKeys.has(r.name)) ? 1.0 : 0.0;
          for (let v = r.v0; v < r.v1; v++) {
            la.infoArr[v * 4 + 3] = flag;
          }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, la.infoBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, la.infoArr);
      }
      buildProceduralCampusLineArt(entry, focusKeys = new Set()) {
        if (!entry?.normTransform || !Array.isArray(entry.buildings) || !entry.buildings.length) return null;
        const nt = entry.normTransform;
        const toRawX = (nx) => nx / nt.s + nt.cx;
        const toRawY = (ny) => Math.max(0, ny / nt.s + nt.cy - nt.minY);
        const toRawZ = (nz) => nz / nt.s + nt.cz;
        const b0x = nt.minX, b0z = nt.minZ, b1x = nt.maxX, b1z = nt.maxZ;
        const roads = [
          [b0x, (b0z + b1z) * 0.5, b1x, (b0z + b1z) * 0.5],
          [(b0x + b1x) * 0.5, b0z, (b0x + b1x) * 0.5, b1z],
        ];
        const boundary = [
          [b0x, b0z, b1x, b0z], [b1x, b0z, b1x, b1z],
          [b1x, b1z, b0x, b1z], [b0x, b1z, b0x, b0z],
        ];
        const buildings = entry.buildings.map((b, idx) => {
          const x0 = toRawX(b.min[0]), x1 = toRawX(b.max[0]);
          const z0 = toRawZ(b.min[2]), z1 = toRawZ(b.max[2]);
          const h = Math.max(4.2, toRawY(b.max[1]) - toRawY(b.min[1]));
          const floors = Math.max(2, Math.min(12, Math.round(h / 4.0)));
          const rings = [];
          for (let f = 0; f <= floors; f++) {
            const ry = (h * f) / floors;
            rings.push({ y: ry, segs: [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]] });
          }
          const verts = [[x0, 0, h, z0], [x1, 0, h, z0], [x1, 0, h, z1], [x0, 0, h, z1]];
          return {
            id: b.bldgKey || `B${idx + 1}`,
            name: b.nodeName || b.name || `B${idx + 1}`,
            c: [(x0 + x1) * 0.5, (z0 + z1) * 0.5],
            height: h,
            rings,
            verts,
          };
        });
        return this.uploadCampusLineArtData(entry.url || "procedural-campus", {
          bounds: [b0x, b0z, b1x, b1z],
          site: { boundary, roads, lots: [], stalls: [], beds: [], trees: [] },
          buildings,
        }, focusKeys);
      }
      _renderLoaderVeilAndLines(vp, nowSec) {
        const gl = this.gl;
        const ov = this.loaderOverlayState;
        if (!gl || !ov || !ov.active) return 0;
        let dc = 0;
        gl.disable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.enable(gl.BLEND);

        // Pass 1: 150 `#070b12` Radial Dark Veil (`#0f1d2e -> #070b12 -> #04070c`)
        const veilAmt = Math.max(0.0, Math.min(1.0, Number(ov.veil) || 0.0));
        if (this.veilProg && veilAmt > 0.002) {
          gl.useProgram(this.veilProg);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.uniform1f(this.uVeilAlpha, veilAmt);
          gl.bindVertexArray(this.skyVao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          dc++;
        }

        // Pass 2: 150 Additive 3D Glowing Campus Wireframe (`lineArtProg`)
        const la = this.activeLineArt;
        const nt = this.getActiveEntry()?.normTransform || this.loaderNormHint;
        const fadeAmt = Math.max(0.0, Math.min(1.0, Number(ov.uFade) || 0.0));
        if (this.lineArtProg && la && nt && fadeAmt > 0.002) {
          const baseShift = this._mat4Identity();
          baseShift[13] = nt.minY || 0.0;
          const rawToNorm = mat4Mul(nt.normMat, baseShift);
          // Note: pre-baked campus line-art JSON uses y=0 as campus ground, so `nt.normMat` maps `(x, y, z)` 1:1!
          const useDirectNorm = (la.sourceKey && String(la.sourceKey).endsWith(".json"));
          const lineMvp = mat4Mul(vp, useDirectNorm ? nt.normMat : rawToNorm);
          gl.useProgram(this.lineArtProg);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.uniformMatrix4fv(this.uLineMvp, false, lineMvp);
          gl.uniform2f(this.uLineCenter, la.center[0], la.center[1]);
          gl.uniform1f(this.uLineGrid, Number(ov.uGrid) || 0.0);
          gl.uniform1f(this.uLinePlan, Number(ov.uPlan) || 0.0);
          gl.uniform1f(this.uLineRise, Number(ov.uRise) || 0.0);
          gl.uniform1f(this.uLineRiseDur, la.riseDur || 0.175);
          gl.uniform1f(this.uLineKey, Number(ov.uKey) || 0.0);
          gl.uniform1f(this.uLineFade, fadeAmt);
          gl.uniform1f(this.uLineTime, nowSec);
          gl.uniform1f(this.uLineOnlyKey, Number(ov.uOnlyKey) || 0.0);
          gl.bindVertexArray(la.vao);
          gl.drawArrays(gl.LINES, 0, la.vertCount);
          dc++;
        }

        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.enable(gl.DEPTH_TEST);
        return dc;
      }
      _srgbToLinear01(c) {
        const v = Math.max(0, Math.min(1, Number(c) || 0));
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      }
      _hexToRgb01(hex, fallback = [0.65, 0.72, 0.78]) {
        const s = String(hex || "").trim().replace(/^#/, "");
        if (s.length !== 6) return fallback;
        const n = parseInt(s, 16);
        if (!Number.isFinite(n)) return fallback;
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }
      _hexToLinearRgb01(hex, fallback = [0.38, 0.48, 0.56]) {
        const srgb = this._hexToRgb01(hex, null);
        if (!srgb) return fallback;
        return [this._srgbToLinear01(srgb[0]), this._srgbToLinear01(srgb[1]), this._srgbToLinear01(srgb[2])];
      }
      _createMeshBuilder() {
        const pos = [], norm = [], uv = [], idx = [];
        const pushTriUv = (ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, u0, v0, u1, v1, u2, v2) => {
          const base = pos.length / 3;
          pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
          norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
          uv.push(u0, v0, u1, v1, u2, v2);
          idx.push(base, base + 1, base + 2);
        };
        const pushTri = (ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz) => {
          pushTriUv(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, 0, 0, 1, 0, 1, 1);
        };
        return {
          addBox(cx, cy, cz, sx, sy, sz) {
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
            pushTri(x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0); pushTri(x0, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0);
            pushTri(x0, y0, z0, x1, y0, z0, x1, y0, z1, 0, -1, 0); pushTri(x0, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0);
            pushTri(x0, y0, z1, x1, y0, z1, x1, y1, z1, 0, 0, 1); pushTri(x0, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1);
            pushTri(x1, y0, z0, x0, y0, z0, x0, y1, z0, 0, 0, -1); pushTri(x1, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1);
            pushTri(x1, y0, z1, x1, y0, z0, x1, y1, z0, 1, 0, 0); pushTri(x1, y0, z1, x1, y1, z0, x1, y1, z1, 1, 0, 0);
            pushTri(x0, y0, z0, x0, y0, z1, x0, y1, z1, -1, 0, 0); pushTri(x0, y0, z0, x0, y1, z1, x0, y1, z0, -1, 0, 0);
          },
          addTaggedBox(cx, cy, cz, sx, sy, sz, tagVal = 1.0) {
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
            const t = Number(tagVal || 1.0);
            pushTriUv(x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0, t, 0, t, 0, t, 0);
            pushTriUv(x0, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, t, 0, t, 0, t, 0);
            pushTriUv(x0, y0, z0, x1, y0, z0, x1, y0, z1, 0, -1, 0, t, 0, t, 0, t, 0);
            pushTriUv(x0, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, t, 0, t, 0, t, 0);
            pushTriUv(x0, y0, z1, x1, y0, z1, x1, y1, z1, 0, 0, 1, t, 0, t, 0, t, 1);
            pushTriUv(x0, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, t, 0, t, 1, t, 1);
            pushTriUv(x1, y0, z0, x0, y0, z0, x0, y1, z0, 0, 0, -1, t, 0, t, 0, t, 1);
            pushTriUv(x1, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, t, 0, t, 1, t, 1);
            pushTriUv(x1, y0, z1, x1, y0, z0, x1, y1, z0, 1, 0, 0, t, 0, t, 0, t, 1);
            pushTriUv(x1, y0, z1, x1, y1, z0, x1, y1, z1, 1, 0, 0, t, 0, t, 1, t, 1);
            pushTriUv(x0, y0, z0, x0, y0, z1, x0, y1, z1, -1, 0, 0, t, 0, t, 0, t, 1);
            pushTriUv(x0, y0, z0, x0, y1, z1, x0, y1, z0, -1, 0, 0, t, 0, t, 1, t, 1);
          },
          addQuadUv(pA, pB, pC, pD, uvA = [0, 0], uvB = [1, 0], uvC = [1, 1], uvD = [0, 1]) {
            const ux = pB[0] - pA[0], uy = pB[1] - pA[1], uz = pB[2] - pA[2];
            const vx = pC[0] - pA[0], vy = pC[1] - pA[1], vz = pC[2] - pA[2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const nLen = Math.hypot(nx, ny, nz);
            if (nLen > 1e-6) {
              nx /= nLen; ny /= nLen; nz /= nLen;
              if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
            } else {
              nx = 0; ny = 1; nz = 0;
            }
            pushTriUv(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], pC[0], pC[1], pC[2], nx, ny, nz, uvA[0], uvA[1], uvB[0], uvB[1], uvC[0], uvC[1]);
            pushTriUv(pA[0], pA[1], pA[2], pC[0], pC[1], pC[2], pD[0], pD[1], pD[2], nx, ny, nz, uvA[0], uvA[1], uvC[0], uvC[1], uvD[0], uvD[1]);
          },
          addSlopedSlabX(xa, xb, ha, hb, za, zb, tDown, tUp, minY = -0.30) {
            const z0 = Math.min(za, zb), z1 = Math.max(za, zb);
            const ya1 = ha + tUp, yb1 = hb + tUp;
            const ya0 = Math.max(minY, ha - tDown), yb0 = Math.max(minY, hb - tDown);
            const dx = Math.max(1e-4, xb - xa), dy = yb1 - ya1;
            const sLen = Math.hypot(dx, dy);
            const tnx = -dy / sLen, tny = dx / sLen;
            // Top sloped face
            pushTri(xa, ya1, z1, xb, yb1, z1, xb, yb1, z0, tnx, tny, 0);
            pushTri(xa, ya1, z1, xb, yb1, z0, xa, ya1, z0, tnx, tny, 0);
            // Bottom face
            pushTri(xa, ya0, z0, xb, yb0, z0, xb, yb0, z1, 0, -1, 0);
            pushTri(xa, ya0, z0, xb, yb0, z1, xa, ya0, z1, 0, -1, 0);
            // +Z & -Z sides
            pushTri(xa, ya0, z1, xb, yb0, z1, xb, yb1, z1, 0, 0, 1);
            pushTri(xa, ya0, z1, xb, yb1, z1, xa, ya1, z1, 0, 0, 1);
            pushTri(xb, yb0, z0, xa, ya0, z0, xa, ya1, z0, 0, 0, -1);
            pushTri(xb, yb0, z0, xa, ya1, z0, xb, yb1, z0, 0, 0, -1);
            // End caps
            pushTri(xa, ya0, z0, xa, ya0, z1, xa, ya1, z1, -1, 0, 0);
            pushTri(xa, ya0, z0, xa, ya1, z1, xa, ya1, z0, -1, 0, 0);
            pushTri(xb, yb0, z1, xb, yb0, z0, xb, yb1, z0, 1, 0, 0);
            pushTri(xb, yb0, z1, xb, yb1, z0, xb, yb1, z1, 1, 0, 0);
          },
          addCrownCluster(cx, y0, cz, rad, h, conifer = false, seedVal = 1.0) {
            const jit = (k) => Math.sin(seedVal * 12.9898 + k * 78.233) * 0.13;
            if (conifer) {
              const segs = 7, yTop = y0 + h;
              for (let i = 0; i < segs; i++) {
                const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
                const r0 = rad * (1.0 + jit(i)), r1 = rad * (1.0 + jit((i + 1) % segs));
                const x0 = cx + Math.cos(a0) * r0, z0 = cz + Math.sin(a0) * r0;
                const x1 = cx + Math.cos(a1) * r1, z1 = cz + Math.sin(a1) * r1;
                const nx = Math.cos((a0 + a1) * 0.5) * 0.82, nz = Math.sin((a0 + a1) * 0.5) * 0.82;
                pushTriUv(x0, y0, z0, x1, y0, z1, cx, yTop, cz, nx, 0.56, nz, seedVal, 0, seedVal, 0, seedVal, 1);
              }
              return;
            }
            const segs = 7, rings = 3, cy = y0 + h * 0.5, ry = h * 0.55;
            const ringPt = (ri, si) => {
              const v = ri / rings;
              const phi = (v - 0.5) * Math.PI * 0.92;
              const a = ((si % segs) / segs) * Math.PI * 2;
              const j = 1.0 + jit(ri * 11 + (si % segs));
              const cp = Math.cos(phi), sp = Math.sin(phi);
              const dx = Math.cos(a) * cp * j, dy = sp * (0.94 + jit(ri * 5) * 0.4), dz = Math.sin(a) * cp * j;
              const nl = Math.hypot(dx, dy, dz) || 1;
              return [cx + dx * rad, cy + dy * ry, cz + dz * rad, dx / nl, dy / nl, dz / nl];
            };
            for (let ri = 0; ri < rings; ri++) {
              for (let si = 0; si < segs; si++) {
                const A = ringPt(ri, si), B = ringPt(ri, si + 1), C = ringPt(ri + 1, si + 1), D = ringPt(ri + 1, si);
                const nx = (A[3] + B[3] + C[3] + D[3]) * 0.25, ny = (A[4] + B[4] + C[4] + D[4]) * 0.25, nz = (A[5] + B[5] + C[5] + D[5]) * 0.25;
                pushTriUv(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], nx, ny, nz, seedVal, ri / rings, seedVal, ri / rings, seedVal, (ri + 1) / rings);
                pushTriUv(A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2], nx, ny, nz, seedVal, ri / rings, seedVal, (ri + 1) / rings, seedVal, (ri + 1) / rings);
              }
            }
          },
          addFlatRectXZ(x0, z0, x1, z1, y) {
            const xa = Math.min(x0, x1), xb = Math.max(x0, x1), za = Math.min(z0, z1), zb = Math.max(z0, z1);
            pushTri(xa, y, zb, xb, y, zb, xb, y, za, 0, 1, 0);
            pushTri(xa, y, zb, xb, y, za, xa, y, za, 0, 1, 0);
          },
          addCylinderY(cx, y0, cz, rBot, rTop, h, segs = 10, capped = true) {
            const y1 = y0 + h;
            for (let i = 0; i < segs; i++) {
              const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
              const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
              pushTri(cx + c0 * rBot, y0, cz + s0 * rBot, cx + c1 * rBot, y0, cz + s1 * rBot, cx + c1 * rTop, y1, cz + s1 * rTop, (c0 + c1) * 0.5, 0.15, (s0 + s1) * 0.5);
              pushTri(cx + c0 * rBot, y0, cz + s0 * rBot, cx + c1 * rTop, y1, cz + s1 * rTop, cx + c0 * rTop, y1, cz + s0 * rTop, (c0 + c1) * 0.5, 0.15, (s0 + s1) * 0.5);
              if (capped && rTop > 0.001) {
                pushTri(cx, y1, cz, cx + c0 * rTop, y1, cz + s0 * rTop, cx + c1 * rTop, y1, cz + s1 * rTop, 0, 1, 0);
              }
            }
          },
          addPolygonXZ(pts, y) {
            if (!Array.isArray(pts) || pts.length < 3) return;
            const clean = pts.map((p) => [Number(p[0]), Number(p[1])]);
            let area = 0;
            for (let i = 0; i < clean.length; i++) {
              const j = (i + 1) % clean.length;
              area += clean[i][0] * clean[j][1] - clean[j][0] * clean[i][1];
            }
            const verts = area < 0 ? clean.slice().reverse() : clean.slice();
            const ptInTri = (px, pz, ax, az, bx, bz, cx, cz) => {
              const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
              const d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz);
              const d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
              const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
              const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
              return !(hasNeg && hasPos);
            };
            let guard = verts.length * 4;
            while (verts.length > 3 && guard-- > 0) {
              let earFound = false;
              for (let i = 0; i < verts.length; i++) {
                const prev = verts[(i - 1 + verts.length) % verts.length];
                const curr = verts[i];
                const next = verts[(i + 1) % verts.length];
                const cross = (curr[0] - prev[0]) * (next[1] - curr[1]) - (curr[1] - prev[1]) * (next[0] - curr[0]);
                if (cross <= 1e-6) continue;
                let blocked = false;
                for (let k = 0; k < verts.length; k++) {
                  if (k === i || k === (i - 1 + verts.length) % verts.length || k === (i + 1) % verts.length) continue;
                  if (ptInTri(verts[k][0], verts[k][1], prev[0], prev[1], curr[0], curr[1], next[0], next[1])) { blocked = true; break; }
                }
                if (!blocked) {
                  pushTri(prev[0], y, prev[1], next[0], y, next[1], curr[0], y, curr[1], 0, 1, 0);
                  verts.splice(i, 1);
                  earFound = true;
                  break;
                }
              }
              if (!earFound) {
                const c0 = verts[0];
                for (let i = 1; i < verts.length - 1; i++) {
                  pushTri(c0[0], y, c0[1], verts[i + 1][0], y, verts[i + 1][1], verts[i][0], y, verts[i][1], 0, 1, 0);
                }
                break;
              }
            }
            if (verts.length === 3) {
              pushTri(verts[0][0], y, verts[0][1], verts[2][0], y, verts[2][1], verts[1][0], y, verts[1][1], 0, 1, 0);
            }
          },
          upload(gl, renderer, normMat, opts = {}) {
            if (!idx.length) return null;
            const posArr = new Float32Array(pos), normArr = new Float32Array(norm), uvArr = new Float32Array(uv);
            const idxArr = pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            const posBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, posArr, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(renderer.aPos); gl.vertexAttribPointer(renderer.aPos, 3, gl.FLOAT, false, 0, 0);
            const normBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, normBuf); gl.bufferData(gl.ARRAY_BUFFER, normArr, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(renderer.aNorm); gl.vertexAttribPointer(renderer.aNorm, 3, gl.FLOAT, false, 0, 0);
            if (renderer.aUv >= 0) {
              const uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uvArr, gl.STATIC_DRAW);
              gl.enableVertexAttribArray(renderer.aUv); gl.vertexAttribPointer(renderer.aUv, 2, gl.FLOAT, false, 0, 0);
            }
            const idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxArr, gl.STATIC_DRAW);
            gl.bindVertexArray(null);
            return {
              vao, posBuf, normBuf, idxBuf,
              idxCount: idxArr.length,
              idxType: idxArr instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
              baseColor: opts.baseColor || [0.72, 0.76, 0.80, 1.0],
              roughness: opts.roughness ?? 0.65,
              metallic: opts.metallic ?? 0.0,
              emissive: opts.emissive || [0, 0, 0],
              glTex: null,
              normWorld: normMat,
              nodeName: opts.nodeName || null,
              equipKey: opts.equipKey || null,
              isProcedural: true,
              castsShadow: opts.castsShadow !== false,
              isGroundPlane: Boolean(opts.isGroundPlane),
              isMountains: Boolean(opts.isMountains),
              isGrassSurf: Boolean(opts.isGrassSurf),
              decalOffset: opts.decalOffset || 0,
              isMezzanineDeck: Boolean(opts.isMezzanineDeck),
              isLampPool: Boolean(opts.isLampPool),
              isLampHead: Boolean(opts.isLampHead),
              isBoundaryGlow: Boolean(opts.isBoundaryGlow),
              isOuterCity: Boolean(opts.isOuterCity),
              matKind: opts.matKind || 0,
              winRate: opts.winRate || 0,
              fanPivot: opts.fanPivot || null,
              fanSlotKey: opts.fanSlotKey || null,
              fanRole: opts.fanRole || null,
              fanRoleIdx: opts.fanRoleIdx ?? -1,
            };
          },
        };
      }
      _enrichPipePrimitive(pos, uv, hasUv) {
        // 150 `pipe-arrow.js` `enrichPipeGeometry`: group vertices into cross-sectional rings by quantized UV,
        // solve true 3D centerline centroids & cumulative meter arc-length `aArc` so elbows/reducers have uniform chevron spacing.
        if (!hasUv || !pos || !uv) return null;
        const n = pos.length / 3;
        if (n < 16 || n > 36000) return null;
        const groupByAxis = (useV) => {
          const m = new Map();
          for (let k = 0; k < n; k++) {
            const val = useV ? uv[k * 2 + 1] : uv[k * 2];
            const key = Math.round(val * 10000);
            let arr = m.get(key);
            if (!arr) { arr = []; m.set(key, arr); }
            arr.push(k);
          }
          return m;
        };
        let ringMap = groupByAxis(false);
        if (ringMap.size < 3 || (n / ringMap.size) < 4.5) {
          const alt = groupByAxis(true);
          if (alt.size >= 3 && (n / alt.size) >= 4.5) ringMap = alt;
        }
        const keys = [...ringMap.keys()].sort((a, b) => a - b);
        if (keys.length < 3 || (n / keys.length) < 4.5) return null;
        const cent = keys.map((key) => {
          const idxs = ringMap.get(key);
          let cx = 0, cy = 0, cz = 0;
          for (let j = 0; j < idxs.length; j++) {
            const k3 = idxs[j] * 3;
            cx += pos[k3]; cy += pos[k3 + 1]; cz += pos[k3 + 2];
          }
          const inv = 1 / idxs.length;
          return [cx * inv, cy * inv, cz * inv];
        });
        const arc = new Float32Array(cent.length);
        for (let i = 1; i < cent.length; i++) {
          arc[i] = arc[i - 1] + Math.hypot(cent[i][0] - cent[i - 1][0], cent[i][1] - cent[i - 1][1], cent[i][2] - cent[i - 1][2]);
        }
        const totalLen = arc[cent.length - 1];
        if (!Number.isFinite(totalLen) || totalLen < 0.18) return null;
        const radii = [];
        for (let i = 0; i < keys.length; i++) {
          const idxs = ringMap.get(keys[i]);
          const c = cent[i];
          let rSum = 0;
          for (let j = 0; j < idxs.length; j++) {
            const k3 = idxs[j] * 3;
            rSum += Math.hypot(pos[k3] - c[0], pos[k3 + 1] - c[1], pos[k3 + 2] - c[2]);
          }
          radii.push(rSum / idxs.length);
        }
        radii.sort((a, b) => a - b);
        const R = radii[Math.floor(radii.length / 2)] || 0.08;
        if (R < 0.008 || R > 1.8) return null;
        const tan = cent.map((_, i) => {
          const a = cent[Math.max(0, i - 1)], b = cent[Math.min(cent.length - 1, i + 1)];
          const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
          const tl = Math.hypot(tx, ty, tz);
          return tl > 1e-6 ? [tx / tl, ty / tl, tz / tl] : [0, 0, 1];
        });
        const arcAxisArr = new Float32Array(n * 4);
        const tanArr = new Float32Array(n * 3);
        for (let i = 0; i < keys.length; i++) {
          const idxs = ringMap.get(keys[i]);
          const sVal = arc[i], c = cent[i], t = tan[i];
          for (let j = 0; j < idxs.length; j++) {
            const k = idxs[j];
            arcAxisArr[k * 4] = sVal;
            arcAxisArr[k * 4 + 1] = c[0]; arcAxisArr[k * 4 + 2] = c[1]; arcAxisArr[k * 4 + 3] = c[2];
            tanArr[k * 3] = t[0]; tanArr[k * 3 + 1] = t[1]; tanArr[k * 3 + 2] = t[2];
          }
        }
        const P = Math.max(Math.max(0.55, Math.min(2.4, R * 13)), totalLen / 26);
        const th = Math.max(0.022, R * 0.55);
        const gap = th * 2.6;
        const span = 2 * gap + th;
        const c0 = span < P ? (P - span) * 0.5 : 0;
        return {
          arcAxisArr, tanArr, R, len: totalLen, rings: keys.length,
          pipePeriod: P,
          pipeChev: new Float32Array([-R * 1.0, th, gap, c0]),
        };
      }
      _ensureCampusPropPrototypes() {
        if (this._propProtos) return this._propProtos;
        const gl = this.gl; if (!gl) return null;
        const rng = (seed) => () => {
          seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
          let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const makeProtoBuilder = () => {
          const p = [], n = [], part = [], idx = [];
          const tri = (ax, ay, az, bx, by, bz, cx, cy, cz, pk, sh = 1.0, em = 0.0) => {
            const ux = bx - ax, uy = by - ay, uz = bz - az;
            const vx = cx - ax, vy = cy - ay, vz = cz - az;
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            const b0 = p.length / 3;
            p.push(ax, ay, az, bx, by, bz, cx, cy, cz);
            n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
            part.push(pk, sh, em, pk, sh, em, pk, sh, em);
            idx.push(b0, b0 + 1, b0 + 2);
          };
          const quad = (A, B, C, D, pk, sh = 1.0, em = 0.0) => {
            tri(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], pk, sh, em);
            tri(A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2], pk, sh, em);
          };
          const box = (cx, cy, cz, sx, sy, sz, pk, sh = 1.0, em = 0.0) => {
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
            quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], pk, sh, em);
            quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], pk, sh, em);
            quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], pk, sh, em);
            quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], pk, sh, em);
            quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], pk, sh, em);
            quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], pk, sh, em);
          };
          const cylY = (cx, y0, cz, rBot, rTop, h, segs, capped, pk, sh = 1.0, rotZ = 0, rotY = 0) => {
            const czR = Math.cos(rotZ), szR = Math.sin(rotZ), cyR = Math.cos(rotY), syR = Math.sin(rotY);
            const xf = (lx, ly, lz) => {
              const x1 = lx * czR - ly * szR, y1 = lx * szR + ly * czR;
              return [cx + x1 * cyR + lz * syR, y0 + y1, cz - x1 * syR + lz * cyR];
            };
            for (let i = 0; i < segs; i++) {
              const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
              const B0 = xf(Math.cos(a0) * rBot, 0, Math.sin(a0) * rBot);
              const B1 = xf(Math.cos(a1) * rBot, 0, Math.sin(a1) * rBot);
              const T1 = xf(Math.cos(a1) * rTop, h, Math.sin(a1) * rTop);
              const T0 = xf(Math.cos(a0) * rTop, h, Math.sin(a0) * rTop);
              quad(B0, B1, T1, T0, pk, sh, 0);
              if (capped && rTop > 1e-4) {
                const CT = xf(0, h, 0);
                tri(CT[0], CT[1], CT[2], T0[0], T0[1], T0[2], T1[0], T1[1], T1[2], pk, sh, 0);
              }
            }
          };
          const cylZ = (cx, cy, cz, r, w, segs, pk) => {
            const z0 = cz - w * 0.5, z1 = cz + w * 0.5;
            for (let i = 0; i < segs; i++) {
              const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
              const x0 = cx + Math.cos(a0) * r, y0 = cy + Math.sin(a0) * r;
              const x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r;
              quad([x0, y0, z1], [x1, y1, z1], [x1, y1, z0], [x0, y0, z0], pk, 1.0, 0);
              tri(cx, cy, z1, x0, y0, z1, x1, y1, z1, pk, 1.0, 0);
              tri(cx, cy, z0, x1, y1, z0, x0, y0, z0, pk, 1.0, 0);
            }
          };
          const icosa = (cx, cy, cz, rad, detail, jitAmt, seed, flatY, pk, sh) => {
            const t = (1 + Math.sqrt(5)) / 2;
            const baseV = [
              [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
              [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
              [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
            ].map((v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; });
            let faces = [
              [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
              [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
              [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
              [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1],
            ].map((f) => [baseV[f[0]], baseV[f[1]], baseV[f[2]]]);
            if (detail > 0) {
              const mid = (a, b) => { const mx = a[0]+b[0], my = a[1]+b[1], mz = a[2]+b[2], l = Math.hypot(mx,my,mz)||1; return [mx/l, my/l, mz/l]; };
              const sub = [];
              for (const [A, B, C] of faces) {
                const ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
                sub.push([A, ab, ca], [B, bc, ab], [C, ca, bc], [ab, bc, ca]);
              }
              faces = sub;
            }
            const R = rng(seed), jMap = new Map();
            const jv = (v) => {
              const k = `${v[0].toFixed(3)},${v[1].toFixed(3)},${v[2].toFixed(3)}`;
              if (!jMap.has(k)) jMap.set(k, 1 - jitAmt + R() * 2 * jitAmt);
              const s = jMap.get(k) * rad;
              return [cx + v[0] * s, cy + v[1] * s * flatY, cz + v[2] * s];
            };
            for (const [A, B, C] of faces) {
              const pA = jv(A), pB = jv(B), pC = jv(C);
              tri(pA[0], pA[1], pA[2], pB[0], pB[1], pB[2], pC[0], pC[1], pC[2], pk, sh, 0);
            }
          };
          // Extrude convex/concave 2D XY profile along Z with optional 3D chamfer (`carGeometryLOD` alignment)
          const extrudeProfileZ = (prof, width, bevel, pk) => {
            const nP = prof.length;
            let area = 0;
            for (let i = 0; i < nP; i++) { const j = (i + 1) % nP; area += prof[i][0] * prof[j][1] - prof[j][0] * prof[i][1]; }
            const pts = area < 0 ? prof.slice().reverse() : prof.slice();
            let pcx = 0, pcy = 0;
            for (const q of pts) { pcx += q[0]; pcy += q[1]; }
            pcx /= nP; pcy /= nP;
            const zHalf = width * 0.5;
            const insetPt = (q, amt) => {
              const dx = q[0] - pcx, dy = q[1] - pcy, l = Math.hypot(dx, dy) || 1;
              const k = Math.max(0.75, (l - amt) / l);
              return [pcx + dx * k, pcy + dy * k];
            };
            const inner = bevel > 0 ? pts.map((q) => insetPt(q, bevel)) : pts;
            const zOuter = zHalf + bevel, zMid = zHalf;
            for (let i = 1; i < nP - 1; i++) {
              tri(inner[0][0], inner[0][1], zOuter, inner[i][0], inner[i][1], zOuter, inner[i + 1][0], inner[i + 1][1], zOuter, pk, 1, 0);
              tri(inner[0][0], inner[0][1], -zOuter, inner[i + 1][0], inner[i + 1][1], -zOuter, inner[i][0], inner[i][1], -zOuter, pk, 1, 0);
            }
            for (let i = 0; i < nP; i++) {
              const j = (i + 1) % nP;
              if (bevel > 0) {
                quad([pts[i][0], pts[i][1], zMid], [pts[j][0], pts[j][1], zMid], [inner[j][0], inner[j][1], zOuter], [inner[i][0], inner[i][1], zOuter], pk, 1, 0);
                quad([pts[j][0], pts[j][1], -zMid], [pts[i][0], pts[i][1], -zMid], [inner[i][0], inner[i][1], -zOuter], [inner[j][0], inner[j][1], -zOuter], pk, 1, 0);
              }
              quad([pts[i][0], pts[i][1], -zMid], [pts[j][0], pts[j][1], -zMid], [pts[j][0], pts[j][1], zMid], [pts[i][0], pts[i][1], zMid], pk, 1, 0);
            }
          };
          const finish = (initCap = 256) => {
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            const pBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(0, 0);
            const nBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(n), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 0);
            const ptBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ptBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 0);
            const iArr = new Uint16Array(idx);
            const iBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iArr, gl.STATIC_DRAW);
            const instBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
            gl.bufferData(gl.ARRAY_BUFFER, initCap * 32, gl.DYNAMIC_DRAW);
            gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(3, 1);
            gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(4, 1);
            gl.bindVertexArray(null);
            return { vao, instBuf, cap: initCap, count: 0, idxCount: iArr.length, tris: Math.floor(iArr.length / 3) };
          };
          return { tri, quad, box, cylY, cylZ, icosa, extrudeProfileZ, finish };
        };
        const makeBroadleaf = (lod, seed) => {
          const R = rng(seed), b = makeProtoBuilder();
          b.cylY(0, 0, 0, 0.20, 0.12, 2.6, [7, 5, 4][lod], false, 0, 1.0);
          if (lod === 0) {
            for (let i = 0; i < 3; i++) {
              b.cylY(0, 2.2, 0, 0.08, 0.04, 1.3, 4, false, 0, 1.0, 0.7, i * 2.1 + R());
            }
          }
          const tiers = lod === 0 ? [[0, 2.9, 1.25, 3], [1, 3.8, 1.05, 3], [2, 4.6, 0.82, 1]]
            : (lod === 1 ? [[0, 3.0, 1.35, 3], [1, 4.1, 1.0, 1]] : [[0, 3.4, 1.7, 1]]);
          for (const [t, y, r, cnt] of tiers) {
            for (let i = 0; i < cnt; i++) {
              const a = (i / cnt) * Math.PI * 2 + R(), d = cnt === 1 ? 0 : r * 0.75;
              b.icosa(Math.cos(a) * d, y + (R() - 0.5) * 0.3, Math.sin(a) * d, r, lod === 0 ? 1 : 0, lod === 0 ? 0.16 : 0.12, seed * 31 + t * 7 + i, 0.80, 1, 0.78 + t * 0.12 + R() * 0.06);
            }
          }
          return b.finish(320);
        };
        const makeConifer = (lod, seed) => {
          const R = rng(seed), b = makeProtoBuilder();
          b.cylY(0, 0, 0, 0.16, 0.10, 1.6, [6, 4, 3][lod], false, 0, 1.0);
          const layers = [4, 3, 1][lod], seg = [9, 6, 5][lod];
          for (let i = 0; i < layers; i++) {
            const f = i / Math.max(1, layers - 1);
            const r = layers === 1 ? 1.5 : (1.75 - f * 1.05);
            const h = layers === 1 ? 4.8 : (2.0 - f * 0.45);
            const y0 = layers === 1 ? 1.2 : (1.9 + i * 1.15);
            b.cylY(0, y0, 0, r, 0.03, h, seg, false, 2, 0.80 + f * 0.25, 0, R() * 3.0);
          }
          return b.finish(220);
        };
        const makeCar = (lod, type) => {
          const b = makeProtoBuilder();
          const L = type === "suv" ? 4.7 : 4.6, W = type === "suv" ? 1.88 : 1.80, H = type === "suv" ? 1.72 : 1.45;
          const hx = L * 0.5, belt = type === "suv" ? 0.98 : 0.82;
          if (lod === 2) {
            b.box(0, 0.24, 0, L, 0.28, W * 0.96, 5);
            b.box(0, 0.38 + H * 0.21, 0, L, H * 0.42, W, 3);
            b.box(-L * 0.06, 0.38 + H * 0.62, 0, L * 0.52, H * 0.40, W * 0.84, 4);
            return b.finish(220);
          }
          const bodyProf = lod === 0
            ? [[-hx, 0.32], [-hx, belt - 0.12], [-hx + 0.12, belt], [-hx * 0.55, belt + 0.03], [hx * 0.45, belt + 0.02], [hx - 0.10, belt - 0.12], [hx, belt - 0.30], [hx, 0.32]]
            : [[-hx, 0.32], [-hx, belt], [hx - 0.15, belt], [hx, belt - 0.25], [hx, 0.32]];
          b.extrudeProfileZ(bodyProf, W, lod === 0 ? 0.04 : 0.0, 3);
          const cabTop = H, cw = W * 0.86;
          const rear = type === "suv" ? (-hx + 0.15) : (-hx * 0.62);
          const front = type === "suv" ? (hx * 0.25) : (hx * 0.32);
          const rs = type === "suv" ? 0.05 : 0.45;
          b.extrudeProfileZ([[rear, belt], [front + 0.55, belt], [front, cabTop], [rear + rs, cabTop]], cw, 0.0, 4);
          b.box((front + rear + rs) * 0.5, cabTop + 0.02, 0, (front - rear) - rs + 0.02, 0.05, cw + 0.02, 3);
          if (lod === 0) {
            b.box((front + rear) * 0.5 + 0.10, (cabTop + belt) * 0.5, 0, 0.10, cabTop - belt, cw + 0.02, 3);
            for (const s of [1, -1]) {
              b.box(front + 0.45, belt + 0.06, s * (W * 0.5 + 0.07), 0.12, 0.10, 0.18, 3);
            }
          }
          const seg = lod === 0 ? 12 : 6, wx = L * 0.32;
          for (const x of [wx, -wx]) {
            for (const s of [1, -1]) {
              const z = s * (W * 0.5 - 0.10);
              b.cylZ(x, 0.33, z, 0.33, 0.22, seg, 5);
              if (lod === 0) b.cylZ(x, 0.33, z + s * 0.115, 0.20, 0.025, 8, 6);
            }
          }
          const ly = belt - 0.18, lz = W * 0.5 - 0.12, lw = lod === 0 ? 0.36 : 0.30;
          const hxOut = hx + (lod === 0 ? 0.045 : 0.012);
          for (const s of [1, -1]) {
            const za = s * lz, zb = s * (lz - lw);
            const zLo = Math.min(za, zb), zHi = Math.max(za, zb);
            b.quad([hxOut, ly - 0.07, zHi], [hxOut, ly - 0.07, zLo], [hxOut, ly + 0.06, zLo], [hxOut, ly + 0.06, zHi], 7);
            b.quad([-hxOut, ly - 0.04, zLo], [-hxOut, ly - 0.04, zHi], [-hxOut, ly + 0.08, zHi], [-hxOut, ly + 0.08, zLo], 8);
          }
          if (lod === 0) {
            b.quad([-hxOut - 0.002, 0.42, -0.25], [-hxOut - 0.002, 0.42, 0.25], [-hxOut - 0.002, 0.55, 0.25], [-hxOut - 0.002, 0.55, -0.25], 9);
          }
          return b.finish(220);
        };
        this._propProtos = {
          trees: [[0, 1, 2].map((l) => makeBroadleaf(l, 11)), [0, 1, 2].map((l) => makeConifer(l, 5))],
          cars: [[0, 1, 2].map((l) => makeCar(l, "sedan")), [0, 1, 2].map((l) => makeCar(l, "suv"))],
        };
        return this._propProtos;
      }
      _updateCampusPropsLod(lodProps, rawEye, tier = "high", force = false) {
        const gl = this.gl;
        const protos = this._ensureCampusPropPrototypes();
        if (!gl || !protos || !lodProps) return;
        const nowMs = performance.now();
        const dxC = rawEye[0] - lodProps.lastCamM[0], dyC = rawEye[1] - lodProps.lastCamM[1], dzC = rawEye[2] - lodProps.lastCamM[2];
        const distMoved = Math.hypot(dxC, dyC, dzC);
        if (!force && lodProps.lastTier === tier && (nowMs - lodProps.lastRelodMs < 250 || distMoved < 5.0)) {
          if (distMoved < 0.08 || (nowMs - lodProps.lastRelodMs < 2000 && distMoved < 5.0)) return;
        }
        lodProps.lastRelodMs = nowMs;
        lodProps.lastCamM = [rawEye[0], rawEye[1], rawEye[2]];
        lodProps.lastTier = tier;
        const treeRules = tier === "low" ? { cap0: 0, d0: 0, d1: 220, minLod: 1, maxLod: 2 }
          : (tier === "mid" ? { cap0: 8, d0: 60, d1: 400, minLod: 0, maxLod: 2 } : { cap0: 18, d0: 110, d1: 480, minLod: 0, maxLod: 2 });
        const carRules = tier === "low" ? { cap0: 0, d0: 0, d1: 0, minLod: 2, maxLod: 2 }
          : (tier === "mid" ? { cap0: 0, d0: 0, d1: 420, minLod: 1, maxLod: 2 } : { cap0: 24, d0: 140, d1: 460, minLod: 0, maxLod: 2 });
        const uploadBucket = (proto, rows) => {
          proto.count = rows.length;
          if (!rows.length) return;
          gl.bindBuffer(gl.ARRAY_BUFFER, proto.instBuf);
          if (rows.length > proto.cap) {
            proto.cap = Math.max(rows.length + 64, proto.cap * 2);
            gl.bufferData(gl.ARRAY_BUFFER, proto.cap * 32, gl.DYNAMIC_DRAW);
          }
          const flat = new Float32Array(rows.length * 8);
          for (let i = 0; i < rows.length; i++) flat.set(rows[i], i * 8);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, flat);
        };
        const pickAndUpload = (items, lastArr, rules, protoGrid) => {
          const n = items.length;
          const dists = new Float32Array(n);
          const order = new Int32Array(n);
          for (let i = 0; i < n; i++) {
            const it = items[i];
            dists[i] = Math.hypot(it.x - rawEye[0], (it.y || 0) - rawEye[1], it.z - rawEye[2]);
            order[i] = i;
          }
          const sorted = Array.from(order).sort((a, b) => dists[a] - dists[b]);
          const buckets = [[[], [], []], [[], [], []]];
          let n0 = 0;
          for (let k = 0; k < sorted.length; k++) {
            const idx = sorted[k];
            const prev = lastArr[idx];
            const h0 = prev === 0 ? 1.1 : 1.0;
            const h1 = prev === 1 ? 1.1 : 1.0;
            let lv = rules.maxLod;
            if (rules.cap0 > 0 && n0 < rules.cap0 && dists[idx] < rules.d0 * h0) { lv = 0; n0++; }
            else if (rules.minLod <= 1 && dists[idx] < rules.d1 * h1) { lv = Math.max(1, rules.minLod); }
            lv = Math.max(lv, rules.minLod);
            lastArr[idx] = lv;
            const it = items[idx];
            buckets[it.ty][lv].push(it.inst8);
          }
          for (let ty = 0; ty < 2; ty++) {
            for (let l = 0; l < 3; l++) uploadBucket(protoGrid[ty][l], buckets[ty][l]);
          }
        };
        pickAndUpload(lodProps.treeItems, lodProps.lastTreeLod, treeRules, protos.trees);
        pickAndUpload(lodProps.carItems, lodProps.lastCarLod, carRules, protos.cars);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
      }
      _parseAndUpload(buf, url, meshoptDecoder = null, preParsedGltf = null) {
        const gl = this.gl, dv = new DataView(buf), jsonLen = dv.getUint32(12, true);
        const gltf = preParsedGltf || JSON.parse(new TextDecoder("utf-8").decode(new Uint8Array(buf, 20, jsonLen)));
        const binChunkStart = 20 + jsonLen;
        // Keep the fetched GLB as one backing buffer. Slicing the BIN chunk here
        // duplicated the entire geometry payload before every upload, which was
        // especially noticeable for the 10 MB Tianjiao model.
        const binDataStart = binChunkStart + 8;
        const decodedViews = (gltf.bufferViews || []).map((bv) => {
          const ext = bv.extensions?.EXT_meshopt_compression;
          if (ext && meshoptDecoder) {
            const src = new Uint8Array(buf, binDataStart + (ext.byteOffset || 0), ext.byteLength);
            const dst = new Uint8Array(ext.count * ext.byteStride);
            meshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter || "NONE");
            return dst;
          }
          return new Uint8Array(buf, binDataStart + (bv.byteOffset || 0), bv.byteLength);
        });
        const draws = [], meshCache = new Map();
        const glTextures = (gltf.textures || []).map((texDef) => {
          const imgDef = gltf.images?.[texDef.source];
          if (!imgDef || imgDef.bufferView === undefined) return null;
          const bytes = decodedViews[imgDef.bufferView];
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([210, 218, 226, 255]));
          const blob = new Blob([bytes], { type: imgDef.mimeType || "image/png" });
          createImageBitmap(blob).then((bmp) => {
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.generateMipmap(gl.TEXTURE_2D);
            bmp.close?.();
          }).catch(() => {});
          return tex;
        });
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity, totalTris = 0;
        const getMeshPrims = (meshIdx) => {
          if (meshCache.has(meshIdx)) return meshCache.get(meshIdx);
          const prims = [];
          for (const prim of gltf.meshes[meshIdx].primitives || []) {
            if (prim.attributes?.POSITION === undefined) continue;
            const pos = this._readAccessor(gltf, decodedViews, prim.attributes.POSITION, true);
            const vCount = pos.length / 3;
            const hasUv = prim.attributes.TEXCOORD_0 !== undefined;
            let norm = prim.attributes.NORMAL !== undefined ? this._readAccessor(gltf, decodedViews, prim.attributes.NORMAL, true) : new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0));
            let uv = hasUv ? this._readAccessor(gltf, decodedViews, prim.attributes.TEXCOORD_0, true) : new Float32Array(vCount * 2);
            const mat = prim.material !== undefined ? gltf.materials?.[prim.material] : null;
            const matName = mat?.name || "";
            const pbr = mat?.pbrMetallicRoughness || {};
            const baseColor = pbr.baseColorFactor || [0.75, 0.80, 0.86, 1.0];
            const roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.65;
            const metallic = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.0;
            const emissive = mat?.emissiveFactor || [0, 0, 0];
            const texIdx = pbr.baseColorTexture?.index;
            const glTex = (texIdx !== undefined && glTextures[texIdx]) ? glTextures[texIdx] : null;
            const pipeArcInfo = this._enrichPipePrimitive(pos, uv, hasUv);
            const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
            const posBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(this.aPos); gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 0, 0);
            const normBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, normBuf); gl.bufferData(gl.ARRAY_BUFFER, norm, gl.STATIC_DRAW);
            gl.enableVertexAttribArray(this.aNorm); gl.vertexAttribPointer(this.aNorm, 3, gl.FLOAT, false, 0, 0);
            if (this.aUv >= 0) {
              const uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
              gl.enableVertexAttribArray(this.aUv); gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0);
            }
            if (pipeArcInfo) {
              const arcBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf); gl.bufferData(gl.ARRAY_BUFFER, pipeArcInfo.arcAxisArr, gl.STATIC_DRAW);
              gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
              const tanBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tanBuf); gl.bufferData(gl.ARRAY_BUFFER, pipeArcInfo.tanArr, gl.STATIC_DRAW);
              gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);
            }
            let idxBuf = null, idxCount = vCount, idxType = 0, rawIdx = null;
            if (prim.indices !== undefined) {
              const idx = this._readAccessor(gltf, decodedViews, prim.indices, false);
              rawIdx = idx;
              idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
              idxCount = idx.length; idxType = idx instanceof Uint32Array ? gl.UNSIGNED_INT : idx instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE;
            }
            gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
            const pAcc = gltf.accessors[prim.attributes.POSITION];
            const uAcc = hasUv ? gltf.accessors[prim.attributes.TEXCOORD_0] : null;
            const pDiv = pAcc.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[pAcc.componentType] || 1) : 1;
            const pMin = (pAcc.min || [0,0,0]).map((v) => v / pDiv), pMax = (pAcc.max || [0,0,0]).map((v) => v / pDiv);
            const primSpan = Math.max(0.65, Math.hypot(pMax[0] - pMin[0], pMax[1] - pMin[1], pMax[2] - pMin[2]));
            const uvDiv = uAcc?.normalized ? ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[uAcc.componentType] || 1) : 1;
            const uvMaxV = (uAcc?.max?.[1] ?? 1.0) / uvDiv;
            const keepRawGeo = /^(asphalt|mat_asphalt|line|mat_lane_mark|grass|mat_grass|trunk|mat_trunk)$/i.test(matName) || (vCount <= 7500 && !hasLegacyFixedNodes);
            prims.push({
              vao, posBuf, normBuf, idxBuf, idxCount, idxType, baseColor, roughness, metallic, emissive, glTex,
              min: pMin, max: pMax, primSpan, uvMaxV, matName,
              hasPipeArc: Boolean(pipeArcInfo),
              pipePeriod: pipeArcInfo ? pipeArcInfo.pipePeriod : 1.2,
              pipeChev: pipeArcInfo ? pipeArcInfo.pipeChev : null,
              rawPos: keepRawGeo ? pos : null,
              rawIdx: keepRawGeo ? rawIdx : null,
            });
          }
          meshCache.set(meshIdx, prims); return prims;
        };
        const hasLegacyFixedNodes = (gltf.nodes || []).some((nd) => /^(Bldg_|[1-9]$)/.test(nd?.name || ""));
        // 150 `GT3D_PAINT_FOLLOW_V2` pre-pass: detect actuator-yellow valve groups under pipe branches
        const GT3D_FITTING_NAME_RE = /三通|四通|两通|二通|直通|弯头|异径|大小头|变径|管箍|接头|法兰|tee|elbow|reducer|coupling|union/i;
        const GT3D_ELECTRIC_VALVE_RE = /(^|[^A-Za-z])(XV|MV|EV|MOV|EMV|DV)[-_]?\d|电动|电磁|执行器|actuator/i;
        const GT3D_INSTRUMENT_RE = /(^|[^A-Za-z])(PI|TI|FI|PT|TT|FT|LT|LI|PG|TG)[-_]?\d|压力表|温度计|仪表|gauge/i;
        const GT3D_INDICATOR_RE = /status_open|status_closed|status-led|blink_led|module-led|_needle|gauge[-_]pointer|swing_gauge/i;
        const isYellowActuatorRgb = (rgb) => {
          if (!rgb) return false;
          const r = rgb[0], g = rgb[1], b = rgb[2];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
          const l = (mx + mn) * 0.5;
          if (d < 1e-4 || l < 0.30 || l > 0.80) return false;
          const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
          if (s < 0.55) return false;
          let h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : (mx === g ? ((b - r) / d + 2) : ((r - g) / d + 4));
          h /= 6;
          return h >= 30 / 360 && h <= 62 / 360;
        };
        const subtreeHasYellowActuator = (nIdx) => {
          const nd = gltf.nodes?.[nIdx]; if (!nd) return false;
          if (nd.mesh !== undefined) {
            for (const prm of gltf.meshes?.[nd.mesh]?.primitives || []) {
              const cf = gltf.materials?.[prm.material]?.pbrMetallicRoughness?.baseColorFactor;
              if (cf && isYellowActuatorRgb(cf)) return true;
            }
          }
          return (nd.children || []).some((ch) => subtreeHasYellowActuator(ch));
        };
        const yellowActuatorNodeIds = new Set();
        (gltf.nodes || []).forEach((nd, idx) => {
          if (/^L-\d+/.test(nd?.name || "")) {
            for (const chIdx of nd.children || []) {
              const chName = gltf.nodes?.[chIdx]?.name || "";
              if (/(_pipe|_flow)(_\d+)?$/i.test(chName)) continue;
              if (gltf.nodes?.[chIdx]?.mesh === undefined && subtreeHasYellowActuator(chIdx)) yellowActuatorNodeIds.add(chIdx);
            }
          }
        });
        const fanWorldCenters = new Map();
        const gaugeWorldPivots = new Map();
        const buildingExtrasByKey = new Map();
        const floorsByBldgId = new Map();
        const visit = (nodeIdx, parentMat, anc = {}, depth = 0) => {
          const node = gltf.nodes[nodeIdx]; if (!node) return;
          const nm = node.name || "";
          if (/_flow(_\d+)?$/i.test(nm) || /_st-closed$/i.test(nm)) return;
          const local = node.matrix ? new Float32Array(node.matrix) : this._mat4FromTRS(node.translation, node.rotation, node.scale);
          const world = mat4Mul(parentMat, local);
          const ex = node.extras && typeof node.extras === "object" ? node.extras : null;
          let equipKey = anc.equipKey || null;
          let buildingId = anc.buildingId || null;
          let chillerUnitIdx = anc.chillerUnitIdx ?? -1;
          let fanSlotKey = anc.fanSlotKey || null;
          let fanUnitIdx = anc.fanUnitIdx ?? -1;
          let gaugeSlotKey = anc.gaugeSlotKey || null;
          let ledUnitIdx = anc.ledUnitIdx ?? -1;
          let isPipeBranch = Boolean(anc.isPipeBranch);
          let pipeBranchName = anc.pipeBranchName || null;
          let pipeUnitIdx = anc.pipeUnitIdx ?? -1;
          let keepOriginalReason = anc.keepOriginalReason || null;
          let fittingGroupKey = anc.fittingGroupKey || null;
          let fittingGroupName = anc.fittingGroupName || null;

          if (ex && ex.kind === "building") {
            equipKey = nm || String(ex.name || ex.buildingId || "");
            buildingId = String(ex.buildingId || equipKey);
            buildingExtrasByKey.set(equipKey, {
              buildingId,
              name: String(ex.name || equipKey),
              floors: Number(ex.floors || 0),
              basements: Number(ex.basements || 0),
              height: Number(ex.height || 0),
              use: String(ex.use || ""),
              labelPosition: Array.isArray(ex.labelPosition) ? ex.labelPosition : null,
            });
          } else if (ex && ex.kind === "floor" && Number.isFinite(Number(ex.floor))) {
            const bId = String(ex.buildingId || buildingId || "");
            if (bId) {
              if (!floorsByBldgId.has(bId)) floorsByBldgId.set(bId, []);
              floorsByBldgId.get(bId).push({
                floor: Number(ex.floor),
                levelId: String(ex.levelId || ex.floor),
                nodeName: nm,
                aabb: Array.isArray(ex.aabb) ? ex.aabb : null,
              });
            }
          }

          const ancKind = (ex && ex.kind) ? String(ex.kind) : (anc.ancKind || null);
          const lotKey = (ex && ex.kind === "parking") ? (nm || `lot_${nodeIdx}`) : (anc.lotKey || null);
          const isEnvNode = Boolean(anc.isEnvNode) || (ex && ["roads", "parking", "landscape", "ground"].includes(ex.kind)) || /^(Env_|Ground|Road|Terrain|Floor|Site_Ground)|场地与道路|地面|道路|绿化|围墙|停车场|连廊|出入口/i.test(nm);
          const isContainerGroup = (depth === 0 && node.mesh === undefined && (node.children?.length > 0)) || nm === "10楼冷热源机房" || nm === "设备" || nm === "管线" || nm === "地下设施与管网示意";
          const isMinorFitting = /^(XV-|V-|PI-|TI-|bolt|nut|screw)/i.test(nm);
          if ((!equipKey && (/^[1-9]$/.test(nm) || /^立式管道离心泵(?:_\d+)?$/.test(nm) || /^PLC控制柜(?:_\d+)?$/.test(nm))) || nm.startsWith("Bldg_")) {
            equipKey = nm;
            if (/^[1-9]$/.test(nm)) chillerUnitIdx = parseInt(nm, 10) - 1;
          } else if (!hasLegacyFixedNodes && !equipKey && nm && !isEnvNode && !isContainerGroup && !isMinorFitting && !/^(Pipe_|L-\d+|Scene|Root|World)/i.test(nm) && !/(_spin_fan|_fan$|弯头|三通|两通|四通|法兰|变径|_supply$|_return$|_underground$|_route$)/i.test(nm) && depth >= 1 && depth <= 3) {
            equipKey = nm;
          }
          const mNumFan = /^([1-9])_spin_fan(_\d+)?$/.exec(nm);
          const isNamedSpinFan = !mNumFan && /(_spin_fan(_\d+)?$|^fan_)/i.test(nm) && !/fan-(rim|recess|hub|cover|scroll|motor)/i.test(nm);
          if (mNumFan || isNamedSpinFan) {
            fanSlotKey = `${nodeIdx}:${nm}`;
            if (mNumFan) fanUnitIdx = (parseInt(mNumFan[1], 10) || 1) - 1;
            fanWorldCenters.set(fanSlotKey, [world[12], world[13], world[14]]);
          }
          if (/(_swing_gauge(_\d+)?$|_gauge_pointer$)/i.test(nm)) {
            gaugeSlotKey = `${nodeIdx}:${nm}`;
            const axLen = Math.hypot(world[8], world[9], world[10]) || 1;
            gaugeWorldPivots.set(gaugeSlotKey, {
              piv: [world[12], world[13], world[14]],
              axis: [world[8] / axLen, world[9] / axLen, world[10] / axLen],
            });
          }
          const mLed = /^([1-9])_(status-led|blink_led)/.exec(nm);
          if (mLed) ledUnitIdx = parseInt(mLed[1], 10) - 1;
          const isFanRim = /_fan-(rim|recess|hub)/.test(nm);
          if (yellowActuatorNodeIds.has(nodeIdx) || GT3D_ELECTRIC_VALVE_RE.test(nm)) keepOriginalReason = "electric-valve";
          else if (!keepOriginalReason && GT3D_INDICATOR_RE.test(nm)) keepOriginalReason = "indicator";
          else if (!keepOriginalReason && GT3D_INSTRUMENT_RE.test(nm)) keepOriginalReason = "instrument";
          let pipeMedium = anc.pipeMedium || null;
          if (/^(Pipe_|L-\d+)/.test(nm) || /_(supply|return)$/i.test(nm)) {
            isPipeBranch = true;
            const mLine = /^(L-\d+(?:-\d+)?)/.exec(nm);
            if (mLine && !pipeBranchName) {
              pipeBranchName = mLine[1];
              const baseLine = pipeBranchName.split("-").slice(0, 2).join("-");
              pipeMedium = /^L-1(1[5-9]|2[0-3]|39)\b/.test(baseLine) ? "supply" : "return";
            } else if (!pipeMedium) {
              pipeMedium = /Supply|供水|出水|_supply$/i.test(nm) ? "supply" : "return";
            }
          } else if (!pipeBranchName && !equipKey && GT3D_FITTING_NAME_RE.test(nm)) {
            isPipeBranch = true;
            if (!fittingGroupKey) { fittingGroupKey = `fit_${nodeIdx}`; fittingGroupName = nm; }
            if (!pipeMedium) pipeMedium = /^三通_(9|1[0-7])$/.test(nm) ? "supply" : "return";
          }
          if (node.mesh !== undefined) {
            const pickKey = equipKey || nm;
            const meshName = gltf.meshes[node.mesh]?.name || "";
            for (const pr of getMeshPrims(node.mesh)) {
              const rawMatCol = pr.baseColor.slice ? pr.baseColor.slice() : [...pr.baseColor];
              let bc = rawMatCol.slice();
              let effMedium = pipeMedium;
              let flowMode = 0;
              const effKeepOrig = keepOriginalReason || (GT3D_INDICATOR_RE.test(nm) ? "indicator" : (GT3D_ELECTRIC_VALVE_RE.test(nm) ? "electric-valve" : (GT3D_INSTRUMENT_RE.test(nm) ? "instrument" : null)));
              if (nm.startsWith("Pipe_")) {
                if (/supply/i.test(pr.matName)) { effMedium = "supply"; bc = [0.578, 0.031, 0.025, 1.0]; flowMode = 2; }
                else if (/return/i.test(pr.matName)) { effMedium = "return"; bc = [0.048, 0.202, 0.386, 1.0]; flowMode = 2; }
                else if (pr.uvMaxV > 2.0) { flowMode = 2; }
              } else if (effMedium && !effKeepOrig) {
                const maxC = Math.max(bc[0], bc[1], bc[2]);
                const minC = Math.min(bc[0], bc[1], bc[2]);
                if (maxC >= 0.015 && (maxC === 0 || (maxC - minC) / maxC < 0.22)) {
                  bc = effMedium === "supply" ? [0.578, 0.031, 0.025, bc[3]] : [0.048, 0.202, 0.386, bc[3]];
                }
                if (/_pipe(_\d+)?$/i.test(nm) || (/^(弯头|变径)/.test(nm) && pr.hasPipeArc)) flowMode = 1;
              }
              const isStatusLedMat = pr.matName === "status" || ledUnitIdx >= 0;
              const effEquipKey = equipKey || (pickKey && pickKey.startsWith("Bldg_") ? pickKey : null);
              draws.push({
                ...pr,
                rawMatColor: rawMatCol,
                origBaseColor: bc.slice(),
                baseColor: bc,
                world,
                nodeName: pickKey,
                rawName: nm,
                meshName,
                buildingId,
                equipKey: effEquipKey,
                chillerUnitIdx,
                isFanRim,
                fanSlotKey,
                fanUnitIdx,
                gaugeSlotKey,
                ledUnitIdx,
                isStatusLedMat,
                isPipeBranch,
                pipeBranchName,
                fittingGroupKey,
                fittingGroupName,
                keepOriginalReason: effKeepOrig,
                pipeMedium: effMedium,
                flowMode,
                pipeLen: pr.primSpan,
                pipeUnitIdx,
                isEnvNode,
                ancKind,
                lotKey,
                hiddenByEnv: false,
                matKind: 0,
                winRate: 0,
                roofMask: null,
              });
              totalTris += Math.floor(pr.idxCount / 3);
              // Exclude schematic underground pipes from bounding box skew if present
              if (!/underground|route/i.test(pr.matName || "")) {
                for (const corner of [pr.min, pr.max]) {
                  const wx = world[0] * corner[0] + world[4] * corner[1] + world[8] * corner[2] + world[12];
                  const wy = world[1] * corner[0] + world[5] * corner[1] + world[9] * corner[2] + world[13];
                  const wz = world[2] * corner[0] + world[6] * corner[1] + world[10] * corner[2] + world[14];
                  if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
                  if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
                  if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
                }
              }
            }
          }
          const nextAnc = { equipKey, buildingId, chillerUnitIdx, fanSlotKey, fanUnitIdx, gaugeSlotKey, ledUnitIdx, isPipeBranch, pipeMedium, pipeBranchName, pipeUnitIdx, keepOriginalReason, fittingGroupKey, fittingGroupName, isEnvNode, ancKind, lotKey };
          for (const cIdx of node.children || []) visit(cIdx, world, nextAnc, depth + 1);
        };
        for (const rootIdx of (gltf.scenes?.[gltf.scene ?? 0]?.nodes || [])) visit(rootIdx, this._mat4Identity(), {}, 0);
        const cx = (minX + maxX) * 0.5 || 0, cy = (minY + maxY) * 0.5 || 0, cz = (minZ + maxZ) * 0.5 || 0;
        const s = 6.2 / Math.max(maxX - minX, maxY - minY, maxZ - minZ, 0.001);
        const normMat = new Float32Array([s,0,0,0, 0,s,0,0, 0,0,s,0, -cx*s,-cy*s,-cz*s,1]);
        const normTransform = { cx, cy, cz, s, normMat, minX, maxX, minY, maxY, minZ, maxZ };
        const fanNormPivots = new Map();
        for (const [fk, wc] of fanWorldCenters.entries()) {
          fanNormPivots.set(fk, [(wc[0] - cx) * s, (wc[1] - cy) * s, (wc[2] - cz) * s]);
        }
        const gaugeNormPivots = new Map();
        for (const [gk, gi] of gaugeWorldPivots.entries()) {
          gaugeNormPivots.set(gk, {
            piv: [(gi.piv[0] - cx) * s, (gi.piv[1] - cy) * s, (gi.piv[2] - cz) * s],
            axis: gi.axis,
          });
        }
        const bldgMap = new Map();
        for (const d of draws) {
          d.normWorld = mat4Mul(normMat, d.world);
          if (d.fanSlotKey && fanNormPivots.has(d.fanSlotKey)) {
            d.fanPivot = fanNormPivots.get(d.fanSlotKey);
          }
          if (d.gaugeSlotKey && gaugeNormPivots.has(d.gaugeSlotKey)) {
            const gp = gaugeNormPivots.get(d.gaugeSlotKey);
            d.gaugePivot = gp.piv;
            d.gaugeAxis = gp.axis;
          }
          const key = d.nodeName;
          const isPickableCustom = !hasLegacyFixedNodes && Boolean(d.equipKey) && !d.isPipeBranch && !d.fanSlotKey && !d.isEnvNode;
          if (key && (key.startsWith("Bldg_") || /^[1-9]$/.test(key) || /^立式管道离心泵(?:_\d+)?$/.test(key) || /^PLC控制柜(?:_\d+)?$/.test(key) || isPickableCustom)) {
            let b = bldgMap.get(key);
            if (!b) {
              const bEx = buildingExtrasByKey.get(key) || null;
              if (key.startsWith("Bldg_")) {
                const displayName = key.replace(/^Bldg_[^_]+_/, "");
                const isHvac = /热泵|冷热/.test(displayName);
                const isHyd = /换热|水力/.test(displayName);
                b = {
                  nodeName: key,
                  name: displayName,
                  isCampusBldg: true,
                  min: [Infinity, Infinity, Infinity],
                  max: [-Infinity, -Infinity, -Infinity],
                  rawMin: [Infinity, Infinity, Infinity],
                  rawMax: [-Infinity, -Infinity, -Infinity],
                  subBoxes: [],
                  hex: isHvac ? "#4ade80" : (isHyd ? "#22c55e" : "#38bdf8"),
                  hint: isHvac
                    ? "● 冷热源主机站 · 点击触发无声过场跳转 ↗"
                    : isHyd
                      ? "● 水力输配站 · 点击打开循环泵组监控与控台 ⚡"
                      : "● 供冷供热楼宇 · 点击聚焦并查看楼宇冷热负荷详情 ⚡",
                  targetDashboardId: null,
                  hmiRole: isHyd ? "circulation_pumps" : null,
                  hmiIndex: 0,
                };
              } else if (/^[1-9]$/.test(key)) {
                const idx = parseInt(key, 10) - 1;
                b = {
                  nodeName: key,
                  name: `${key}# 涡旋风冷热泵机组`,
                  min: [Infinity, Infinity, Infinity],
                  max: [-Infinity, -Infinity, -Infinity],
                  rawMin: [Infinity, Infinity, Infinity],
                  rawMax: [-Infinity, -Infinity, -Infinity],
                  subBoxes: [],
                  hex: "#38bdf8",
                  hint: "点击打开机组启停与设定点控制抽屉 ⚡",
                  hmiRole: "heat_pump_units",
                  hmiIndex: idx,
                };
              } else if (/^立式管道离心泵(?:_\d+)?$/.test(key)) {
                const idx = key.endsWith("_2") ? 1 : 0;
                b = {
                  nodeName: key,
                  name: `${idx + 1}# 变频循环水泵`,
                  min: [Infinity, Infinity, Infinity],
                  max: [-Infinity, -Infinity, -Infinity],
                  rawMin: [Infinity, Infinity, Infinity],
                  rawMax: [-Infinity, -Infinity, -Infinity],
                  subBoxes: [],
                  hex: "#22c55e",
                  hint: "点击打开循环水泵变频与启停控制 ⚡",
                  hmiRole: "circulation_pumps",
                  hmiIndex: idx,
                };
              } else if (/^PLC控制柜(?:_\d+)?$/.test(key)) {
                const idx = key.endsWith("_2") ? 1 : 0;
                b = {
                  nodeName: key,
                  name: idx === 0 ? "PLC自控与变频控制柜" : "总进线配电计量柜",
                  min: [Infinity, Infinity, Infinity],
                  max: [-Infinity, -Infinity, -Infinity],
                  rawMin: [Infinity, Infinity, Infinity],
                  rawMax: [-Infinity, -Infinity, -Infinity],
                  subBoxes: [],
                  hex: "#f59e0b",
                  hint: "点击打开控制与配电柜状态抽屉 ⚡",
                  hmiRole: "plc_controllers",
                  hmiIndex: idx,
                };
              } else {
                const isPump = /泵|pump/i.test(key);
                const isTower = /冷却塔|tower/i.test(key) && !/泵/.test(key);
                const isAux = /软化水|补水|水箱|加药|集水器|分水器|开闭所/i.test(key);
                const isHvacUnit = /冷机|离心机|螺杆机|冷水机|冷吨|锅炉|模块机|热泵|chiller|boiler|module/i.test(key);
                const guessBuilding = Boolean(bEx) || (!isPump && !isTower && !isAux && !isHvacUnit && /Building|Tower|楼|诊|院|馆|站|舱|房|室|门卫/i.test(key));
                b = {
                  nodeName: key,
                  name: bEx?.name || key,
                  buildingId: bEx?.buildingId || null,
                  buildingMeta: bEx,
                  floors: bEx?.buildingId ? (floorsByBldgId.get(bEx.buildingId) || []) : [],
                  isCampusBldg: guessBuilding,
                  min: [Infinity, Infinity, Infinity],
                  max: [-Infinity, -Infinity, -Infinity],
                  rawMin: [Infinity, Infinity, Infinity],
                  rawMax: [-Infinity, -Infinity, -Infinity],
                  subBoxes: [],
                  hex: isPump ? "#22c55e" : (isTower ? "#818cf8" : (isAux ? "#2dd4bf" : "#38bdf8")),
                  hint: guessBuilding
                    ? "● 院区建筑单体 · 点击展开逐层楼板切片与能源详情 ⚡"
                    : isPump
                      ? "● 水力输配循环泵 · 点击打开水泵变频与启停抽屉 ⚡"
                      : isTower
                        ? "● 冷却塔风机组 · 点击查看冷却风机运行状态 ⚡"
                        : isAux
                          ? "● 水处理/集分水与配电设施 · 点击查看运行状态抽屉 ⚡"
                          : "● 冷热源主机/锅炉设备 · 点击打开实时工况诊断抽屉 ⚡",
                  hmiRole: guessBuilding ? null : (isPump ? "circulation_pumps" : (isTower ? "terminal_fans" : (isAux ? "plc_controllers" : "heat_pump_units"))),
                  hmiIndex: 0,
                };
              }
              bldgMap.set(key, b);
            }
            const nw = d.normWorld, rw = d.world;
            const smin = [Infinity, Infinity, Infinity], smax = [-Infinity, -Infinity, -Infinity];
            const xs = [d.min[0], d.max[0]], ys = [d.min[1], d.max[1]], zs = [d.min[2], d.max[2]];
            for (const x0 of xs) for (const y0 of ys) for (const z0 of zs) {
              const nx = nw[0]*x0 + nw[4]*y0 + nw[8]*z0 + nw[12];
              const ny = nw[1]*x0 + nw[5]*y0 + nw[9]*z0 + nw[13];
              const nz = nw[2]*x0 + nw[6]*y0 + nw[10]*z0 + nw[14];
              const rx = rw[0]*x0 + rw[4]*y0 + rw[8]*z0 + rw[12];
              const ry = rw[1]*x0 + rw[5]*y0 + rw[9]*z0 + rw[13];
              const rz = rw[2]*x0 + rw[6]*y0 + rw[10]*z0 + rw[14];
              if (nx < smin[0]) smin[0] = nx; if (nx > smax[0]) smax[0] = nx;
              if (ny < smin[1]) smin[1] = ny; if (ny > smax[1]) smax[1] = ny;
              if (nz < smin[2]) smin[2] = nz; if (nz > smax[2]) smax[2] = nz;
              if (nx < b.min[0]) b.min[0] = nx; if (nx > b.max[0]) b.max[0] = nx;
              if (ny < b.min[1]) b.min[1] = ny; if (ny > b.max[1]) b.max[1] = ny;
              if (nz < b.min[2]) b.min[2] = nz; if (nz > b.max[2]) b.max[2] = nz;
              if (rx < b.rawMin[0]) b.rawMin[0] = rx; if (rx > b.rawMax[0]) b.rawMax[0] = rx;
              if (ry < b.rawMin[1]) b.rawMin[1] = ry; if (ry > b.rawMax[1]) b.rawMax[1] = ry;
              if (rz < b.rawMin[2]) b.rawMin[2] = rz; if (rz > b.rawMax[2]) b.rawMax[2] = rz;
            }
            b.subBoxes.push([smin, smax]);
          }
        }
        const hasPipes = draws.some((d) => d.isPipeBranch);
        const normMinY = Number.isFinite(minY) ? (minY - cy) * s : -1.2;
        const normRadius = (Number.isFinite(maxX) && Number.isFinite(maxZ))
          ? Math.max((maxX - minX) * s, (maxZ - minZ) * s) * 0.5
          : 3.0;
        return {
          draws,
          proceduralDraws: [],
          procSig: "",
          buildings: Array.from(bldgMap.values()),
          normTransform,
          hasPipes,
          meshCount: draws.length,
          totalTris,
          url,
          normMinY,
          normRadius: Math.max(normRadius || 2.8, 1.8),
        };
      }
      applyDeclarativeSceneSpec(sceneSpec, tier = "high") {
        const gl = this.gl;
        const entry = this.activeKey ? this.lruCache.get(this.activeKey) : null;
        if (!gl || !entry || entry.isSplat || !entry.normTransform) return;
        const campusEnv = sceneSpec?.campusEnv || null;
        const plantEnv = sceneSpec?.plantEnv || null;
        // 天骄机房模型的管道应持续呈现水流。仅在没有任何设备状态可用时
        // 使用演示流动，真实遥测到达后仍由设备运行状态决定分支是否流动。
        entry.forcePipeFlow = sceneSpec?.kind === "tianjiao-chiller";
        const sig = JSON.stringify({ sId: sceneSpec?.id, tier, hasC: Boolean(campusEnv), hasP: Boolean(plantEnv) });
        if (entry.procSig === sig) return;
        entry.procSig = sig;
        entry.proceduralDraws = [];
        entry.lodProps = null;

        const { cx, cy, cz, s, normMat } = entry.normTransform;
        // Reset base draws first
        for (const d of entry.draws) {
          d.hiddenByEnv = false;
          d.matKind = 0;
          d.winRate = 0;
          d.roofMask = null;
          d.pipeMediumKey = d.isPipeBranch ? (d.pipeMedium || "supply") : null;
          d.baseColor = d.origBaseColor.slice();
        }

        // 1) Declarative Plant Environment (`mezzanineDecks` + `pipeColorRules` + `branchUnitByPipe` + `GT3D_PAINT_FOLLOW_V2` 3D Port Adjacency)
        if (plantEnv) {
          const branchMap = (plantEnv.branchUnitByPipe && typeof plantEnv.branchUnitByPipe === "object") ? plantEnv.branchUnitByPipe : {};
          const rules = Array.isArray(plantEnv.pipeColorRules) ? plantEnv.pipeColorRules : [];
          const coloredPipeEntries = [];
          const extractWorldVertsAndBox = (d) => {
            if (!d.rawPos) return null;
            const P = d.rawPos, W = d.world, n = P.length / 3;
            const step = n > 1200 ? Math.ceil(n / 1200) : 1;
            const v = [];
            let bx0 = Infinity, by0 = Infinity, bz0 = Infinity, bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
            for (let i = 0; i < n; i += step) {
              const k = i * 3, lx = P[k], ly = P[k + 1], lz = P[k + 2];
              const wx = W[0] * lx + W[4] * ly + W[8] * lz + W[12];
              const wy = W[1] * lx + W[5] * ly + W[9] * lz + W[13];
              const wz = W[2] * lx + W[6] * ly + W[10] * lz + W[14];
              v.push(wx, wy, wz);
              if (wx < bx0) bx0 = wx; if (wx > bx1) bx1 = wx;
              if (wy < by0) by0 = wy; if (wy > by1) by1 = wy;
              if (wz < bz0) bz0 = wz; if (wz > bz1) bz1 = wz;
            }
            return v.length ? { v, min: [bx0, by0, bz0], max: [bx1, by1, bz1] } : null;
          };
          for (const d of entry.draws) {
            if (!d.isPipeBranch) continue;
            if (d.pipeBranchName) {
              const bLine = d.pipeBranchName.split("-").slice(0, 2).join("-");
              if (branchMap[d.pipeBranchName] !== undefined) d.pipeUnitIdx = Number(branchMap[d.pipeBranchName]);
              else if (branchMap[bLine] !== undefined) d.pipeUnitIdx = Number(branchMap[bLine]);
            }
            if (d.keepOriginalReason) {
              if (d.rawMatColor) d.baseColor = d.rawMatColor.slice();
              d.flowMode = 0;
              continue;
            }
            if (!d.pipeBranchName) continue;
            const baseLine = d.pipeBranchName.split("-").slice(0, 2).join("-");
            const matched = rules.find((r) => Array.isArray(r.prefixes) && (r.prefixes.includes(d.pipeBranchName) || r.prefixes.includes(baseLine)));
            const chosenHex = (matched && matched.hex) ? String(matched.hex).toUpperCase() : null;
            if (chosenHex) {
              const rgb = this._hexToLinearRgb01(chosenHex, d.origBaseColor);
              d.baseColor = [rgb[0], rgb[1], rgb[2], d.origBaseColor[3] ?? 1.0];
              d.roughness = 0.42;
              d.metallic = 0.35;
              d.emissive = [0, 0, 0];
              d.pipeMediumKey = (matched && matched.medium) || d.pipeMediumKey;
              const isArrowMesh = /_pipe(_\d+)?$/i.test(d.rawName || "") || /^Pipe_/i.test(d.rawName || "") || (/^(弯头|变径|elbow|reducer)/i.test(d.rawName || "") && d.hasPipeArc);
              d.flowMode = isArrowMesh ? 1 : 0;
              if (/_pipe(_\d+)?$/i.test(d.rawName || "")) {
                const wb = extractWorldVertsAndBox(d);
                if (wb) coloredPipeEntries.push({ key: d.pipeBranchName, hex: chosenHex, medium: d.pipeMediumKey, unitIdx: d.pipeUnitIdx, ...wb });
              }
            }
          }
          // 150 `GT3D_PAINT_FOLLOW_V2`: Standalone fittings (`三通/两通/四通/弯头/变径`) inherit circuit paint via 3D port spatial-hash adjacency
          if (coloredPipeEntries.length) {
            const T = 0.015;
            const fitGroups = new Map();
            for (const d of entry.draws) {
              if (!d.fittingGroupKey || d.pipeBranchName || d.keepOriginalReason) continue;
              if (!fitGroups.has(d.fittingGroupKey)) fitGroups.set(d.fittingGroupKey, []);
              fitGroups.get(d.fittingGroupKey).push(d);
            }
            let followedGroups = 0;
            for (const [fgKey, fDraws] of fitGroups.entries()) {
              const fv = [];
              let fx0 = Infinity, fy0 = Infinity, fz0 = Infinity, fx1 = -Infinity, fy1 = -Infinity, fz1 = -Infinity;
              for (const fd of fDraws) {
                const wb = extractWorldVertsAndBox(fd);
                if (!wb) continue;
                for (let i = 0; i < wb.v.length; i += 3) {
                  const x = wb.v[i], y = wb.v[i + 1], z = wb.v[i + 2];
                  fv.push(x, y, z);
                  if (x < fx0) fx0 = x; if (x > fx1) fx1 = x;
                  if (y < fy0) fy0 = y; if (y > fy1) fy1 = y;
                  if (z < fz0) fz0 = z; if (z > fz1) fz1 = z;
                }
              }
              if (!fv.length) continue;
              fx0 -= T; fy0 -= T; fz0 -= T; fx1 += T; fy1 += T; fz1 += T;
              const cell = (x) => Math.floor(x / T);
              const H = new Map();
              for (let i = 0; i < fv.length; i += 3) {
                const ck = `${cell(fv[i])},${cell(fv[i + 1])},${cell(fv[i + 2])}`;
                let bucket = H.get(ck); if (!bucket) { bucket = []; H.set(ck, bucket); }
                bucket.push(i);
              }
              const nearPort = (x, y, z) => {
                const cx0 = cell(x), cy0 = cell(y), cz0 = cell(z), t2 = T * T;
                for (let a = -1; a <= 1; a++) {
                  for (let b = -1; b <= 1; b++) {
                    for (let c = -1; c <= 1; c++) {
                      const bucket = H.get(`${cx0 + a},${cy0 + b},${cz0 + c}`);
                      if (!bucket) continue;
                      for (const idx of bucket) {
                        const dx = fv[idx] - x, dy = fv[idx + 1] - y, dz = fv[idx + 2] - z;
                        if (dx * dx + dy * dy + dz * dz <= t2) return true;
                      }
                    }
                  }
                }
                return false;
              };
              const touches = [];
              for (const p of coloredPipeEntries) {
                if (p.max[0] < fx0 || p.min[0] > fx1 || p.max[1] < fy0 || p.min[1] > fy1 || p.max[2] < fz0 || p.min[2] > fz1) continue;
                let hits = 0;
                const pv = p.v;
                for (let i = 0; i < pv.length; i += 3) {
                  const x = pv[i], y = pv[i + 1], z = pv[i + 2];
                  if (x < fx0 || x > fx1 || y < fy0 || y > fy1 || z < fz0 || z > fz1) continue;
                  if (nearPort(x, y, z)) hits++;
                }
                if (hits >= 2) touches.push({ hex: p.hex, medium: p.medium, unitIdx: p.unitIdx, hits });
              }
              if (!touches.length) continue;
              const byHex = new Map();
              for (const t of touches) {
                const sObj = byHex.get(t.hex) || { n: 0, hits: 0, best: t };
                sObj.n++; sObj.hits += t.hits;
                if (t.hits > sObj.best.hits) sObj.best = t;
                byHex.set(t.hex, sObj);
              }
              const win = [...byHex.entries()].sort((a, b) => (b[1].n - a[1].n) || (b[1].hits - a[1].hits))[0][1].best;
              const rgb = this._hexToLinearRgb01(win.hex, fDraws[0].origBaseColor);
              for (const fd of fDraws) {
                if (fd.keepOriginalReason) continue;
                fd.baseColor = [rgb[0], rgb[1], rgb[2], fd.origBaseColor[3] ?? 1.0];
                fd.roughness = 0.45;
                fd.metallic = 0.33;
                fd.emissive = [0, 0, 0];
                fd.pipeMediumKey = win.medium || fd.pipeMediumKey;
                if (win.unitIdx >= 0) fd.pipeUnitIdx = win.unitIdx;
                if (fd.hasPipeArc && /弯头|变径|异径|elbow|reducer/i.test(fd.fittingGroupName || fd.rawName || "")) fd.flowMode = 1;
              }
              followedGroups++;
            }
            entry.fittingFollowStats = { totalGroups: fitGroups.size, followedGroups };
          }
          for (const d of entry.draws) {
            if (!d.equipKey && !d.isPipeBranch && !d.keepOriginalReason && !d.pipeMediumKey) {
              d.baseColor = [d.origBaseColor[0] * 0.92, d.origBaseColor[1] * 0.92, d.origBaseColor[2] * 0.92, d.origBaseColor[3] ?? 1.0];
              d.roughness = Math.min(0.96, (d.roughness ?? 0.55) + 0.05);
            }
          }
          // 150 `scene.js` `addContactShadow`: soft ground contact shadow pads under floor-mounted units so units anchor on the GridHelper
          {
            const csInner = this._createMeshBuilder();
            const csOuter = this._createMeshBuilder();
            const ntCs = entry.normTransform || {};
            const baseFloorY = Number.isFinite(ntCs.minY) ? ntCs.minY : 0.0;
            for (const b of entry.buildings) {
              if (b.isCampusBldg || !Array.isArray(b.rawMin) || !Number.isFinite(b.rawMin[0])) continue;
              if (b.rawMin[1] - baseFloorY > 0.95) continue;
              const cxU = (b.rawMin[0] + b.rawMax[0]) * 0.5, czU = (b.rawMin[2] + b.rawMax[2]) * 0.5;
              const hwU = Math.max(0.45, (b.rawMax[0] - b.rawMin[0]) * 0.56);
              const hdU = Math.max(0.45, (b.rawMax[2] - b.rawMin[2]) * 0.56);
              const syU = baseFloorY + 0.008;
              csInner.addFlatRectXZ(cxU - hwU * 0.85, czU - hdU * 0.85, cxU + hwU * 0.85, czU + hdU * 0.85, syU + 0.002);
              csOuter.addFlatRectXZ(cxU - hwU * 1.18, czU - hdU * 1.18, cxU + hwU * 1.18, czU + hdU * 1.18, syU);
            }
            const ciDraw = csInner.upload(gl, this, normMat, { baseColor: [0.004, 0.006, 0.010, 0.34], roughness: 1.0, metallic: 0.0, castsShadow: false, isMezzanineDeck: true, decalOffset: -1 });
            const coDraw = csOuter.upload(gl, this, normMat, { baseColor: [0.004, 0.006, 0.010, 0.14], roughness: 1.0, metallic: 0.0, castsShadow: false, isMezzanineDeck: true, decalOffset: -1 });
            if (coDraw) entry.proceduralDraws.push(coDraw);
            if (ciDraw) entry.proceduralDraws.push(ciDraw);
          }
          const decks = Array.isArray(plantEnv.mezzanineDecks) ? plantEnv.mezzanineDecks : [];
          if (decks.length) {
            const deckBuilder = this._createMeshBuilder();
            const railBuilder = this._createMeshBuilder();
            const trimBuilder = this._createMeshBuilder();
            for (const dk of decks) {
              const dcx = Number(dk.cx || 0), dcz = Number(dk.cz || 0), dw = Number(dk.w || 8), dd = Number(dk.d || 8), dy = Number(dk.deckY || 7.93);
              deckBuilder.addBox(dcx, dy, dcz, dw, 0.14, dd);
              for (let bi = 0; bi <= 2; bi++) {
                deckBuilder.addBox(dcx, dy - 0.18, dcz - dd * 0.5 + (dd * 0.5) * bi, dw, 0.22, 0.16);
              }
              for (let gz = dcz - dd * 0.5 + 0.4; gz < dcz + dd * 0.5; gz += 0.65) {
                railBuilder.addBox(dcx, dy + 0.08, gz, dw - 0.35, 0.015, 0.06);
              }
              const colH = Math.max(1.0, dy - 0.07);
              for (const kx of (dk.columnsX || [dcx - dw * 0.5, dcx + dw * 0.5])) {
                for (const kz of (dk.columnsZ || [dcz - dd * 0.5, dcz + dd * 0.5])) {
                  deckBuilder.addBox(kx, colH * 0.5, kz, 0.32, colH, 0.32);
                  railBuilder.addBox(kx, colH - 0.06, kz, 0.48, 0.12, 0.48);
                }
              }
              const hw = dw * 0.5, hd = dd * 0.5, ry = dy + 0.07;
              const addRailEdge = (x1, z1, x2, z2) => {
                const len = Math.hypot(x2 - x1, z2 - z1);
                const steps = Math.max(2, Math.round(len / 1.7));
                for (let si = 0; si <= steps; si++) {
                  const t = si / steps;
                  railBuilder.addBox(x1 + (x2 - x1) * t, ry + 0.55, z1 + (z2 - z1) * t, 0.055, 1.1, 0.055);
                }
                const alongX = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
                for (const bh of [0.52, 1.04]) {
                  railBuilder.addBox((x1 + x2) * 0.5, ry + bh, (z1 + z2) * 0.5, alongX ? len : 0.045, 0.045, alongX ? 0.045 : len);
                }
                trimBuilder.addBox((x1 + x2) * 0.5, ry + 0.02, (z1 + z2) * 0.5, alongX ? len : 0.07, 0.04, alongX ? 0.07 : len);
              };
              addRailEdge(dcx - hw, dcz + hd, dcx + hw, dcz + hd);
              addRailEdge(dcx + hw, dcz + hd, dcx + hw, dcz - hd);
              addRailEdge(dcx - hw, dcz + hd, dcx - hw, dcz - hd);
            }
            // 150 `www/3d/js/scene.js` L492 true linear dark-slate steel (`0x141c26` / `0x33505f` / `0x28323f`)
            const dDraw = deckBuilder.upload(gl, this, normMat, { baseColor: [0.008, 0.013, 0.021, 1.0], roughness: 0.52, metallic: 0.70, isMezzanineDeck: true });
            const rDraw = railBuilder.upload(gl, this, normMat, { baseColor: [0.033, 0.080, 0.115, 1.0], roughness: 0.36, metallic: 0.88, isMezzanineDeck: true });
            const tDraw = trimBuilder.upload(gl, this, normMat, { baseColor: [0.021, 0.032, 0.049, 1.0], roughness: 0.40, metallic: 0.84, emissive: [0, 0, 0], isMezzanineDeck: true });
            if (dDraw) entry.proceduralDraws.push(dDraw);
            if (rDraw) entry.proceduralDraws.push(rDraw);
            if (tDraw) entry.proceduralDraws.push(tDraw);
          }
        }

        // 2) Declarative Campus Environment (`roofPlant` + `surroundingPlan` + `propsSpec` + `precip-cover.js` adaptive coverageBox)
        if (campusEnv) {
          const roof = campusEnv.roofPlant || null;
          const plan = campusEnv.surroundingPlan || null;
          const pSpec = campusEnv.propsSpec || {};
          // 150 `precip-cover.js` (`gt-precip-cover-1`): adaptive coverageBox & precipCounts from model AABB ∪ paving ∪ outer.bands
          {
            const ntCov = entry.normTransform || {};
            let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, topY = 0;
            const addRect = (a, b, c, d) => {
              if (![a, b, c, d].every(Number.isFinite)) return;
              x0 = Math.min(x0, a, b); x1 = Math.max(x1, a, b);
              z0 = Math.min(z0, c, d); z1 = Math.max(z1, c, d);
            };
            if (Number.isFinite(ntCov.minX) && Number.isFinite(ntCov.maxX)) {
              addRect(ntCov.minX, ntCov.maxX, ntCov.minZ, ntCov.maxZ);
              topY = Math.max(topY, Number(ntCov.maxY) || 0);
            }
            if (plan?.paving) addRect(plan.paving.minX, plan.paving.maxX, plan.paving.minZ, plan.paving.maxZ);
            for (const b of (plan?.outer?.bands || [])) {
              if (Array.isArray(b) && b.length >= 4) addRect(b[0], b[1], b[2], b[3]);
            }
            if (Number.isFinite(x0)) {
              const cb = { minX: x0 - 40, maxX: x1 + 40, minZ: z0 - 40, maxZ: z1 + 40, top: Math.max(70, topY + 30) };
              const spanX = Math.max(120, cb.maxX - cb.minX), spanZ = Math.max(120, cb.maxZ - cb.minZ);
              const area = spanX * spanZ;
              const rainCap = tier === "low" ? 6500 : (tier === "mid" ? 18000 : 34000);
              const snowCap = tier === "low" ? 4200 : (tier === "mid" ? 10000 : 18000);
              entry.precipCover = {
                ...cb,
                spanXZ: Math.min(520, Math.max(spanX, spanZ)),
                area,
                rainFar: Math.max(3600, Math.min(rainCap, Math.round(area * 0.16))),
                snowFar: Math.max(2400, Math.min(snowCap, Math.round(area * 0.10))),
              };
            }
          }

          // Dress campus GLB materials (aligned with 150 `LOOK` table: satin aluminum seams, paving puddles, room-pair windows, glass)
          for (const d of entry.draws) {
            const mn = d.matName || "";
            if (/^(underground|supply|return|route)$/i.test(mn)) {
              d.hiddenByEnv = true;
              continue;
            }
            if (pSpec.treesEnabled !== false && /^(trunk|tree\d)$/i.test(mn)) {
              d.hiddenByEnv = true;
              continue;
            }
            d.castsShadow = !/^(grass|asphalt|line|paving|gateIn|gateOut|base)$/i.test(mn);
            if (mn === "wall") {
              d.matKind = 8;
              d.baseColor = [0.58, 0.62, 0.66, 1.0];
              d.roughness = 0.68;
            } else if (mn === "panel-seam") {
              d.matKind = 8;
              d.baseColor = [0.14, 0.16, 0.19, 1.0];
              d.roughness = 0.42;
            } else if (mn === "slab") {
              d.baseColor = [0.52, 0.51, 0.48, 1.0];
              d.roughness = 0.85;
            } else if (mn === "roof") {
              d.baseColor = [0.30, 0.31, 0.29, 1.0];
              d.roughness = 0.90;
            } else if (mn === "mullion") {
              d.baseColor = [0.14, 0.17, 0.19, 1.0];
              d.roughness = 0.45;
            } else if (mn === "metal") {
              d.baseColor = [0.24, 0.27, 0.30, 1.0];
              d.roughness = 0.42;
              d.metallic = 0.62;
            } else if (mn === "paving" || mn === "base") {
              d.matKind = 9;
              d.baseColor = mn === "paving" ? [0.34, 0.33, 0.30, 1.0] : [0.30, 0.29, 0.27, 1.0];
              d.roughness = 0.88;
            } else if (mn === "line") {
              d.matKind = 9;
              d.baseColor = [0.74, 0.73, 0.66, 1.0];
              d.roughness = 0.80;
              d.decalOffset = -3;
            } else if (mn === "gateIn") {
              d.matKind = 9;
              d.baseColor = [0.05, 0.26, 0.16, 1.0];
              d.decalOffset = -4;
            } else if (mn === "gateOut") {
              d.matKind = 9;
              d.baseColor = [0.44, 0.15, 0.06, 1.0];
              d.decalOffset = -4;
            } else if (mn === "asphalt") {
              d.matKind = 9;
              d.baseColor = [0.20, 0.21, 0.23, 1.0];
              d.roughness = 0.94;
              d.decalOffset = -2;
            } else if (mn === "grass") {
              d.matKind = 9;
              d.baseColor = [0.32, 0.48, 0.22, 1.0];
              d.roughness = 0.95;
              d.isGrassSurf = true;
              d.decalOffset = -1;
            } else if (mn === "glass") {
              d.baseColor = [0.19, 0.28, 0.36, 1.0];
              d.roughness = 0.10;
            } else if (mn === "glass-lit" && pSpec.windowLitEnabled !== false) {
              d.matKind = 1;
              d.baseColor = [0.18, 0.27, 0.34, 1.0];
              d.roughness = 0.12;
              const bn = d.nodeName || "";
              d.winRate = /住院/.test(bn) ? 0.62 : /发热/.test(bn) ? 0.50 : /康复/.test(bn) ? 0.42 : /手术/.test(bn) ? 0.36 : /医技|放射|PET/.test(bn) ? 0.26 : /门诊/.test(bn) ? 0.12 : /门卫|警务/.test(bn) ? 0.90 : 0.20;
            }
            if (roof && roof.hideOld && d.buildingId === roof.building) {
              if ((roof.hideOld.meshes || []).includes(mn)) {
                d.hiddenByEnv = true;
              } else if ((roof.hideOld.maskMaterials || []).includes(mn)) {
                const r0 = roof.hideOld.rects?.[0] || [0, 0, 0, 0];
                const r1 = roof.hideOld.rects?.[1] || [0, 0, 0, 0];
                d.roofMask = { yAbove: Number(roof.hideOld.yAbove || 41.79), r0, r1 };
              }
            }
          }

          // Build Declarative Roof Plant on Target Building (`roof.building`: plinth + modules + dual-fan cooling towers)
          if (roof && Array.isArray(roof.modules)) {
            const hostBldg = entry.buildings.find((b) => b.buildingId === roof.building || b.nodeName.includes(roof.building));
            const hostKey = hostBldg?.nodeName || String(roof.building || "ROOF_HOST");
            const ry = Number(roof.roofY || 41.81);
            const [ox, oz] = roof.frame?.origin || [-76.96, -64.19];
            const rfBody = this._createMeshBuilder();
            const rfDark = this._createMeshBuilder();
            let baseTop = ry;
            if (roof.plinth) {
              const x0 = ox + roof.plinth.sw[0], z0 = oz - roof.plinth.sw[1];
              const x1 = ox + roof.plinth.ne[0], z1 = oz - roof.plinth.ne[1];
              const ph = Number(roof.plinth.h || 0.3);
              rfDark.addBox((x0 + x1) * 0.5, ry + ph * 0.5, (z0 + z1) * 0.5, Math.abs(x1 - x0), ph, Math.abs(z1 - z0));
              baseTop = ry + ph;
            }
            const [mx, mz, mh] = roof.module?.size || [1.19, 2.6, 1.18];
            for (const u of roof.modules) {
              rfBody.addBox(u.x, baseTop + mh * 0.5, u.z, mx, mh, mz);
              rfDark.addBox(u.x, baseTop + mh * 0.5, u.z, mx + 0.02, mh * 0.68, mz * 0.82);
              for (const fzOff of [-mz * 0.24, mz * 0.24]) {
                rfDark.addCylinderY(u.x, baseTop + mh, u.z + fzOff, 0.42, 0.42, 0.06, 10, true);
              }
            }
            for (const tw of (roof.towers || [])) {
              const [tx, tz, th] = tw.size || [2.34, 5.17, 2.93];
              rfBody.addBox(tw.x, ry + th * 0.5, tw.z, tx, th, tz);
              rfDark.addBox(tw.x, ry + th * 0.28, tw.z, tx + 0.03, th * 0.36, tz * 0.88);
              (tw.fansN || []).forEach((fn, fIdx) => {
                const fz = oz - fn, fr = Number(tw.fanR || 0.92);
                rfBody.addCylinderY(tw.x, ry + th, fz, fr * 1.03, fr, 0.44, 12, false);
                const fanBlade = this._createMeshBuilder();
                for (let bi = 0; bi < 4; bi++) {
                  const ang = (bi / 4) * Math.PI;
                  fanBlade.addBox(tw.x, ry + th + 0.28, fz, Math.cos(ang) * fr * 1.72 + 0.14, 0.04, Math.sin(ang) * fr * 1.72 + 0.14);
                }
                const fDraw = fanBlade.upload(gl, this, normMat, {
                  baseColor: [0.78, 0.84, 0.90, 1.0],
                  roughness: 0.32,
                  nodeName: hostKey,
                  equipKey: hostKey,
                  castsShadow: true,
                  fanPivot: [(tw.x - cx) * s, (ry + th + 0.28 - cy) * s, (fz - cz) * s],
                  fanSlotKey: `roof_ct_fan_${fIdx}`,
                  fanRole: "heat_pump_units",
                  fanRoleIdx: fIdx,
                });
                if (fDraw) entry.proceduralDraws.push(fDraw);
              });
            }
            const rbDraw = rfBody.upload(gl, this, normMat, { baseColor: [0.80, 0.82, 0.84, 1.0], roughness: 0.52, nodeName: hostKey, equipKey: hostKey, castsShadow: true });
            const rdDraw = rfDark.upload(gl, this, normMat, { baseColor: [0.15, 0.17, 0.20, 1.0], roughness: 0.58, nodeName: hostKey, equipKey: hostKey, castsShadow: true });
            if (rbDraw) entry.proceduralDraws.push(rbDraw);
            if (rdDraw) entry.proceduralDraws.push(rdDraw);
          }

          // Build Multi-Kilometer Surroundings (16km Basin Ground + 8~12km Taiyuan East/West Mountains + 3km Roads + Sloped Viaduct + Xuefu Park Lakes + Urban Blocks + Props)
          if (plan) {
            const groundExtent = Number(plan.groundExtentM || 16000.0) * 0.5;
            const ntBounds = entry.normTransform || {};
            const pv = plan.paving || { minX: ntBounds.minX ?? -85, maxX: ntBounds.maxX ?? 85, minZ: ntBounds.minZ ?? -95, maxZ: ntBounds.maxZ ?? 95 };
            const mask = plan.mask || [pv.minX - 12.0, pv.maxX + 12.0, pv.minZ - 12.0, pv.maxZ + 12.0];

            const ptInPoly = (px, pz, poly) => {
              let inside = false;
              for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
                if (((zi > pz) !== (zj > pz)) && (px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi)) inside = !inside;
              }
              return inside;
            };
            const roadRects = [];
            for (const rd of (plan.roads || [])) {
              const maxS = Math.max(...(rd.strips || [[0, rd.width || 24]]).map((st) => Number(st[1] || 0)));
              const cA = rd.c0, cB = rd.c0 + Number(rd.dir || 1) * maxS;
              const lo = Math.min(cA, cB), hi = Math.max(cA, cB);
              roadRects.push(rd.axis === "x" ? [rd.from, rd.to, lo, hi] : [lo, hi, rd.from, rd.to]);
            }
            if (plan.viaduct) {
              roadRects.push([plan.viaduct.from - 6, plan.viaduct.to + 6, plan.viaduct.zc - plan.viaduct.width * 0.5 - 3, plan.viaduct.zc + plan.viaduct.width * 0.5 + 3]);
            }
            for (const wk of (plan.walks || [])) roadRects.push(wk);
            const resRects = (plan.residential || []).map(([rx, rz, rw, rd]) => [rx - rw * 0.5, rx + rw * 0.5, rz - rd * 0.5, rz + rd * 0.5]);
            const inRect = (x, z, m, R) => x > R[0] - m && x < R[1] + m && z > R[2] - m && z < R[3] + m;
            const inSite = (x, z, m = 42) => x > pv.minX - m && x < pv.maxX + m && z > pv.minZ - m && z < pv.maxZ + m;
            const inRoad = (x, z, m = 0) => roadRects.some((R) => inRect(x, z, m, R));
            const inRes = (x, z, m = 0) => resRects.some((R) => inRect(x, z, m, R));
            const inPark = (x, z) => Array.isArray(plan.park?.outline) && ptInPoly(x, z, plan.park.outline);
            const inLake = (x, z) => Array.isArray(plan.park?.lakes) && plan.park.lakes.some((L) => ptInPoly(x, z, L));

            // 2A) 16 km × 16 km Basin Ground Plane (`y = -0.38m`)
            const basinGround = this._createMeshBuilder();
            basinGround.addFlatRectXZ(-groundExtent, -groundExtent, groundExtent, groundExtent, -0.38);

            // 2B) 8~12 km Taiyuan West & East Mountain Horizon Ring (256 segments, West 580~720m, East 320~400m)
            const mtnBuilder = this._createMeshBuilder();
            if (plan.mountains?.enabled !== false) {
              const mCfg = plan.mountains || {};
              const segs = Number(mCfg.segments || 256);
              const baseR = Number(mCfg.radiusM || 9500.0);
              const skirtM = Number(mCfg.skirtM || 2600.0);
              const wPull = Number(mCfg.westPullM || 1500.0);
              const ePull = Number(mCfg.eastPullM || 800.0);
              const wBoost = Number(mCfg.westBoostM || 520.0);
              const eBoost = Number(mCfg.eastBoostM || 260.0);
              const ringPts = [];
              for (let i = 0; i <= segs; i++) {
                const a = (i / segs) * Math.PI * 2;
                const ux = Math.cos(a), uz = Math.sin(a);
                const west = Math.max(0, -ux), east = Math.max(0, ux);
                const n = 0.55 * Math.sin(a * 9 + 1.3) + 0.30 * Math.sin(a * 23 + 0.4) + 0.15 * Math.sin(a * 57);
                const h = Number(mCfg.baseHeightM || 60.0) + west * wBoost + east * eBoost + n * (50 + west * 150 + east * 80);
                const r = baseR - west * wPull - east * ePull;
                ringPts.push({
                  ox: ux * (r + skirtM), oy: -22.0, oz: uz * (r + skirtM),
                  ix: ux * r, iy: h, iz: uz * r,
                });
              }
              for (let i = 0; i < segs; i++) {
                const p0 = ringPts[i], p1 = ringPts[i + 1];
                mtnBuilder.addQuadUv(
                  [p0.ox, p0.oy, p0.oz], [p1.ox, p1.oy, p1.oz], [p1.ix, p1.iy, p1.iz], [p0.ix, p0.iy, p0.iz],
                  [0.0, 0.0], [0.0, 1.0], [1.0, 1.0], [1.0, 0.0]
                );
              }
            }

            // 2C) Full 3 km Multi-Strip Roads (`-1500m .. +1500m`) + Gaps + Walks + Bike Lanes + Medians
            const roadAsphalt2 = this._createMeshBuilder();
            const roadAsphalt3 = this._createMeshBuilder();
            const roadBike = this._createMeshBuilder();
            const roadWalk = this._createMeshBuilder();
            const roadMedian = this._createMeshBuilder();
            const roadGreen = this._createMeshBuilder();

            for (const rd of (plan.roads || [])) {
              const alongX = rd.axis === "x";
              const dir = Number(rd.dir || 1);
              const f0 = Number(rd.from ?? -1500.0), f1 = Number(rd.to ?? 1500.0);
              for (const st of (rd.strips || [[0, rd.width || 24, "asphalt", 2]])) {
                const sa = Number(st[0]), sb = Number(st[1]), kind = st[2] || "asphalt", lanes = Number(st[3] || 0);
                let spans = [[f0, f1]];
                if (kind !== "asphalt" && Array.isArray(rd.gaps)) {
                  for (const [g0, g1] of rd.gaps) {
                    const nextSpans = [];
                    for (const [sA, sB] of spans) {
                      if (g1 <= sA || g0 >= sB) nextSpans.push([sA, sB]);
                      else {
                        if (g0 - sA > 0.5) nextSpans.push([sA, g0]);
                        if (sB - g1 > 0.5) nextSpans.push([g1, sB]);
                      }
                    }
                    spans = nextSpans;
                  }
                }
                const c1 = rd.c0 + dir * sa, c2 = rd.c0 + dir * sb;
                const yMap = { asphalt: -0.28, bike: -0.26, walk: -0.18, green: -0.16, median: -0.14 };
                const yLvl = yMap[kind] ?? -0.24;
                const targetBuilder = kind === "asphalt"
                  ? (lanes >= 3 ? roadAsphalt3 : roadAsphalt2)
                  : (kind === "bike" ? roadBike : (kind === "walk" ? roadWalk : (kind === "median" ? roadMedian : roadGreen)));
                for (const [sA, sB] of spans) {
                  if (alongX) {
                    const za = Math.min(c1, c2), zb = Math.max(c1, c2);
                    targetBuilder.addQuadUv([sA, yLvl, zb], [sB, yLvl, zb], [sB, yLvl, za], [sA, yLvl, za], [0, sA], [0, sB], [1, sB], [1, sA]);
                  } else {
                    const xa = Math.min(c1, c2), xb = Math.max(c1, c2);
                    targetBuilder.addQuadUv([xa, yLvl, sB], [xb, yLvl, sB], [xb, yLvl, sA], [xa, yLvl, sA], [0, sB], [1, sB], [1, sA], [0, sA]);
                  }
                }
              }
            }
            for (const [wx0, wx1, wz0, wz1] of (plan.walks || [])) {
              roadWalk.addFlatRectXZ(wx0, wz0, wx1, wz1, -0.18);
            }

            // 2D) Sloped 120m Approach-Ramp Viaduct + Crash Barriers + Pier Caps + West Perimeter Wall
            const viaductConc = this._createMeshBuilder();
            const viaductDark = this._createMeshBuilder();
            const wallBody = this._createMeshBuilder();
            const wallCope = this._createMeshBuilder();
            if (plan.viaduct) {
              const vd = plan.viaduct;
              const vf = Number(vd.from ?? -577.0), vt = Number(vd.to ?? 491.0), vr = Number(vd.ramp ?? 120.0);
              const vH = Number(vd.deckY ?? 8.5), vT = Number(vd.deckT ?? 1.4), vW = Number(vd.width ?? 22.0);
              const z0 = vd.zc - vW * 0.5, z1 = vd.zc + vW * 0.5;
              const hAt = (x) => vH * Math.min(1.0, Math.max(0.0, (x - vf) / vr), Math.max(0.0, (vt - x) / vr));
              const xs = [vf, vf + vr * 0.5, vf + vr, vt - vr, vt - vr * 0.5, vt];
              for (let i = 0; i < xs.length - 1; i++) {
                const xa = xs[i], xb = xs[i + 1], ha = hAt(xa), hb = hAt(xb);
                viaductConc.addSlopedSlabX(xa, xb, ha, hb, z0, z1, vT, 0.0, -0.30);
                viaductDark.addSlopedSlabX(xa, xb, ha, hb, z0, z0 + 0.42, 0.0, 1.0, -0.30);
                viaductDark.addSlopedSlabX(xa, xb, ha, hb, z1 - 0.42, z1, 0.0, 1.0, -0.30);
              }
              const pStep = Number(vd.pierEvery || 30.0);
              const pw0 = vd.pierW?.[0] || 1.6, pw1 = vd.pierW?.[1] || 1.0;
              for (let px = vf + vr * 0.4; px <= vt - vr * 0.4; px += pStep) {
                if (px > 82 && px < 134) continue;
                const ph = hAt(px) - vT;
                if (ph < 1.5) continue;
                viaductDark.addBox(px, (ph - 0.35) * 0.5, vd.zc, pw1, ph + 0.35, pw0 * 4.4);
                viaductConc.addBox(px, ph - 0.55, vd.zc, 1.8, 1.1, vW - 3.0);
              }
            }
            if (plan.wall) {
              const wl = plan.wall;
              wallBody.addBox(wl.x, wl.h * 0.5 - 0.15, (wl.z0 + wl.z1) * 0.5, wl.t, wl.h + 0.3, wl.z1 - wl.z0);
              wallCope.addBox(wl.x, wl.h + 0.06, (wl.z0 + wl.z1) * 0.5, wl.t * 1.9, 0.12, wl.z1 - wl.z0);
            }

            // 2E) Xuefu Park Lawn & High-Resolution Dual Lakes
            const parkLawn = this._createMeshBuilder();
            const parkWater = this._createMeshBuilder();
            if (plan.park) {
              if (Array.isArray(plan.park.outline)) parkLawn.addPolygonXZ(plan.park.outline, -0.31);
              for (const lk of (plan.park.lakes || [])) {
                parkWater.addPolygonXZ(lk, -0.22);
              }
            }

            // 2F) Surrounding City Blocks: 30 West Residential + 70 `outer.bands` Street-Front + Multi-km Urban Fabric
            const cityBuilder = this._createMeshBuilder();
            let seed = 20261130;
            const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
            const placedBoxes = [];
            let bldgSeedId = 1.0;
            for (const [rx, rz, rw, rd, rh] of (plan.residential || [])) {
              cityBuilder.addTaggedBox(rx, rh * 0.5 - 0.35, rz, rw, rh, rd, bldgSeedId++);
              placedBoxes.push([rx, rz, rw, rd]);
            }
            const bands = plan.outer?.bands || [[-420, 90, 152, 200], [-420, 90, -160, -118], [132, 170, 96, 160]];
            const maxBandPlots = tier === "low" ? 28 : (tier === "mid" ? 50 : Number(plan.outer?.maxPlots || 70));
            let bandPlaced = 0, bandGuard = 0;
            while (bands.length && bandPlaced < maxBandPlots && bandGuard++ < maxBandPlots * 35) {
              const B = bands[Math.floor(rand() * bands.length)];
              const bx = B[0] + rand() * (B[1] - B[0]), bz = B[2] + rand() * (B[3] - B[2]);
              const bw = 14 + rand() * 22, bd = 10 + rand() * 14, bh = 9 + rand() * 18;
              const rr = Math.max(bw, bd) * 0.5;
              if (inSite(bx, bz, rr + 38) || inRect(bx, bz, rr + 5, mask) || inRoad(bx, bz, rr + 3) || inPark(bx, bz) || inRes(bx, bz, rr + 4)) continue;
              if (placedBoxes.some(([px, pz, pw, pd]) => Math.abs(px - bx) < (pw + bw) * 0.5 + 6 && Math.abs(pz - bz) < (pd + bd) * 0.5 + 6)) continue;
              cityBuilder.addTaggedBox(bx, bh * 0.5 - 0.35, bz, bw, bh, bd, bldgSeedId++);
              placedBoxes.push([bx, bz, bw, bd]);
              bandPlaced++;
            }
            // Multi-kilometer outer Taiyuan urban silhouette ring (`260m .. 1650m`, keeping camera sightline clear)
            const farPlotsTarget = tier === "low" ? 55 : (tier === "mid" ? 115 : Number(plan.outer?.farCityPlots ?? 185));
            const gStep = Number(plan.grid?.step || 160), gx0 = Number(plan.grid?.x0 || 0), gz0 = Number(plan.grid?.z0 || 0);
            entry.urbanGrid = [gx0, gz0, gStep];
            entry.groundMask = [Number(mask[0]), Number(mask[1]), Number(mask[2]), Number(mask[3])];
            let farPlaced = 0, farGuard = 0;
            while (farPlaced < farPlotsTarget && farGuard++ < farPlotsTarget * 28) {
              const ang = rand() * Math.PI * 2;
              const rad = 240 + Math.pow(rand(), 1.45) * 1450;
              let fx = Math.cos(ang) * rad, fz = Math.sin(ang) * rad;
              const snapX = Math.floor((fx - gx0) / gStep) * gStep + gx0 + gStep * 0.5;
              const snapZ = Math.floor((fz - gz0) / gStep) * gStep + gz0 + gStep * 0.5;
              fx = snapX + (rand() - 0.5) * 96;
              fz = snapZ + (rand() - 0.5) * 96;
              const rot90 = rand() < 0.25;
              const fw = rot90 ? (12 + rand() * 20) : (16 + rand() * 28);
              const fd = rot90 ? (16 + rand() * 28) : (12 + rand() * 20);
              const tall = rand() < (rad < 580 ? 0.08 : 0.28);
              const fh = (tall ? (38 + rand() * 48) : (10 + rand() * 22)) * (1.0 - Math.min(0.55, rad / 4200));
              const rr = Math.max(fw, fd) * 0.5;
              if (inSite(fx, fz, rr + 48) || inRect(fx, fz, rr + 8, mask) || inRoad(fx, fz, rr + 5) || inPark(fx, fz) || inPark(fx + rr, fz) || inPark(fx - rr, fz)) continue;
              // Keep east-to-west home bird's-eye sightline corridor clear
              if (fx > 70 && fx < 340 && Math.abs(fz - 2) < 135) continue;
              if (placedBoxes.some(([px, pz, pw, pd]) => Math.abs(px - fx) < (pw + fw) * 0.5 + 8 && Math.abs(pz - fz) < (pd + fd) * 0.5 + 8)) continue;
              cityBuilder.addTaggedBox(fx, fh * 0.5 - 0.38, fz, fw, fh, fd, bldgSeedId++);
              placedBoxes.push([fx, fz, fw, fd]);
              farPlaced++;
            }

            // 2G) Campus Boundary Pulse Curtain (`3.2m` wall + ground ribbon)
            const glowRing = this._createMeshBuilder();
            const bw = 1.35, cwH = 3.2;
            glowRing.addFlatRectXZ(pv.minX - bw, pv.maxZ, pv.maxX + bw, pv.maxZ + bw, 0.08);
            glowRing.addFlatRectXZ(pv.minX - bw, pv.minZ - bw, pv.maxX + bw, pv.minZ, 0.08);
            glowRing.addFlatRectXZ(pv.maxX, pv.minZ, pv.maxX + bw, pv.maxZ, 0.08);
            glowRing.addFlatRectXZ(pv.minX - bw, pv.minZ, pv.minX, pv.maxZ, 0.08);
            glowRing.addBox((pv.minX + pv.maxX) * 0.5, cwH * 0.5 + 0.08, pv.maxZ + 0.25, (pv.maxX - pv.minX) + bw * 2, cwH, 0.24);
            glowRing.addBox((pv.minX + pv.maxX) * 0.5, cwH * 0.5 + 0.08, pv.minZ - 0.25, (pv.maxX - pv.minX) + bw * 2, cwH, 0.24);
            glowRing.addBox(pv.maxX + 0.25, cwH * 0.5 + 0.08, (pv.minZ + pv.maxZ) * 0.5, 0.24, cwH, pv.maxZ - pv.minZ);
            glowRing.addBox(pv.minX - 0.25, cwH * 0.5 + 0.08, (pv.minZ + pv.maxZ) * 0.5, 0.24, cwH, pv.maxZ - pv.minZ);

            // 2H) 150 `campus-props.js` Aligned 450-Tri Sedan/SUV + v3 Broadleaf/Conifer 3-Tier LOD + 2.4m Road Avoidance + Streetlamps
            this._ensureCampusPropPrototypes();
            const lampPoles = this._createMeshBuilder();
            const lampHeads = this._createMeshBuilder();
            const lampPools = this._createMeshBuilder();

            const worldTrisOfDraw = (d) => {
              if (!d || !d.rawPos) return [];
              const P = d.rawPos, I = d.rawIdx, W = d.world;
              const cnt = I ? I.length : (P.length / 3);
              const out = new Float32Array(cnt * 3);
              for (let i = 0; i < cnt; i++) {
                const vi = (I ? I[i] : i) * 3;
                const lx = P[vi], ly = P[vi + 1], lz = P[vi + 2];
                out[i * 3] = W[0] * lx + W[4] * ly + W[8] * lz + W[12];
                out[i * 3 + 1] = W[1] * lx + W[5] * ly + W[9] * lz + W[13];
                out[i * 3 + 2] = W[2] * lx + W[6] * ly + W[10] * lz + W[14];
              }
              return out;
            };
            const topTrisOf = (t) => {
              const res = [];
              for (let i = 0; i < t.length; i += 9) {
                const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2];
                const vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
                const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
                const L = Math.hypot(nx, ny, nz) || 1;
                if (Math.abs(ny / L) > 0.88) {
                  res.push([t[i], t[i + 2], t[i + 3], t[i + 5], t[i + 6], t[i + 8], Math.max(t[i + 1], t[i + 4], t[i + 7])]);
                }
              }
              return res;
            };
            const inTriXZ = (x, z, T) => {
              const d1 = (x - T[2]) * (T[1] - T[3]) - (T[0] - T[2]) * (z - T[3]);
              const d2 = (x - T[4]) * (T[3] - T[5]) - (T[2] - T[4]) * (z - T[5]);
              const d3 = (x - T[0]) * (T[5] - T[1]) - (T[4] - T[0]) * (z - T[1]);
              return !(((d1 < 0) || (d2 < 0) || (d3 < 0)) && ((d1 > 0) || (d2 > 0) || (d3 > 0)));
            };
            const inPolyXZ = (x, z, tris) => tris.some((T) => inTriXZ(x, z, T));
            const boundaryEdgesOf = (tris) => {
              const qk = (x, z) => `${Math.round(x * 50)},${Math.round(z * 50)}`, E = new Map();
              for (const T of tris) {
                for (const [a, b, c] of [[0, 2, 4], [2, 4, 0], [4, 0, 2]]) {
                  const k1 = qk(T[a], T[a + 1]), k2 = qk(T[b], T[b + 1]);
                  if (k1 === k2) continue;
                  const ek = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
                  const hit = E.get(ek);
                  if (hit) hit.n++;
                  else E.set(ek, { n: 1, a: [T[a], T[a + 1]], b: [T[b], T[b + 1]], c: [T[c], T[c + 1]], y: T[6] });
                }
              }
              return [...E.values()].filter((e) => e.n === 1);
            };
            const boxesOfDraws = (ds) => {
              const boxes = [];
              for (const d of ds) {
                const t = worldTrisOfDraw(d);
                for (let i = 0; i < t.length; i += 9) {
                  const f = [
                    Math.min(t[i], t[i + 3], t[i + 6]), Math.min(t[i + 2], t[i + 5], t[i + 8]),
                    Math.max(t[i], t[i + 3], t[i + 6]), Math.max(t[i + 2], t[i + 5], t[i + 8]),
                    Math.max(t[i + 1], t[i + 4], t[i + 7]),
                  ];
                  let hit = null;
                  for (const b of boxes) {
                    if (f[0] <= b[2] + 0.03 && f[2] >= b[0] - 0.03 && f[1] <= b[3] + 0.03 && f[3] >= b[1] - 0.03) { hit = b; break; }
                  }
                  if (hit) {
                    hit[0] = Math.min(hit[0], f[0]); hit[1] = Math.min(hit[1], f[1]);
                    hit[2] = Math.max(hit[2], f[2]); hit[3] = Math.max(hit[3], f[3]); hit[4] = Math.max(hit[4], f[4]);
                  } else boxes.push(f);
                }
              }
              return boxes;
            };
            const minDistEdges = (x, z, edges) => {
              let dMin = 1e9;
              for (const e of edges) {
                const x1 = e.a[0], z1 = e.a[1], x2 = e.b[0], z2 = e.b[1];
                const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz;
                if (l2 < 1e-12) { dMin = Math.min(dMin, Math.hypot(x - x1, z - z1)); continue; }
                const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / l2));
                dMin = Math.min(dMin, Math.hypot(x - (x1 + t * dx), z - (z1 + t * dz)));
              }
              return dMin;
            };
            const inCampusBld = (x, z, m = 0.8) => entry.buildings.some((b) => b.isCampusBldg && x > b.rawMin[0] - m && x < b.rawMax[0] + m && z > b.rawMin[2] - m && z < b.rawMax[2] + m);

            const treeItems = [];
            let treeClearStats = { moved: 0, dropped: 0, culled: 0 };
            if (pSpec.treesEnabled !== false) {
              const [gxA, gxB, gzA, gzB] = Array.isArray(pSpec.treeGroveRect) && pSpec.treeGroveRect.length === 4
                ? pSpec.treeGroveRect
                : [pv.minX, pv.maxX, pv.minZ, pv.maxZ];
              const roadDraws = entry.draws.filter((d) => d.rawPos && /^(asphalt|mat_asphalt)$/i.test(d.matName) && d.ancKind !== "parking");
              const grassDraws = entry.draws.filter((d) => d.rawPos && /^(grass|mat_grass)$/i.test(d.matName));
              const trunkDraws = entry.draws.filter((d) => d.rawPos && /^(trunk|mat_trunk)$/i.test(d.matName));
              const roadTris = roadDraws.flatMap((d) => topTrisOf(worldTrisOfDraw(d)));
              const roadEdges = boundaryEdgesOf(roadTris);
              const grassTris = grassDraws.flatMap((d) => topTrisOf(worldTrisOfDraw(d)));

              const rawTrunks = boxesOfDraws(trunkDraws).map((b) => ({
                x: (b[0] + b[2]) * 0.5, z: (b[1] + b[3]) * 0.5, y: 0,
                s: Math.max(1.1, Math.min(1.8, b[4] / 2.6)),
              }));
              let groveCandidates = rawTrunks.filter((p) => p.x >= gxA && p.x <= gxB && p.z >= gzA && p.z <= gzB);
              treeClearStats.culled = Math.max(0, rawTrunks.length - groveCandidates.length);
              if (groveCandidates.length < 18) {
                const targetGrove = 36;
                while (groveCandidates.length < targetGrove) {
                  groveCandidates.push({
                    x: gxA + 2.2 + rand() * (gxB - gxA - 4.4),
                    z: gzA + 2.2 + rand() * (gzB - gzA - 4.4),
                    y: 0, s: 1.05 + rand() * 0.42,
                  });
                }
              }
              // 150 `clearTreesOffRoads(..., clear = 2.4)`: 2.4m clearance off campus asphalt roads & 2.6m spacing
              if (roadTris.length) {
                const okRoad = (x, z, c) => !inPolyXZ(x, z, roadTris) && minDistEdges(x, z, roadEdges) >= c && !inCampusBld(x, z, 0.8);
                const onGrass = (x, z) => !grassTris.length || inPolyXZ(x, z, grassTris);
                let gxC = 0, gzC = 0, gN = 0;
                for (const p of groveCandidates) if (onGrass(p.x, p.z)) { gxC += p.x; gzC += p.z; gN++; }
                if (gN) { gxC /= gN; gzC /= gN; }
                const used = groveCandidates.map((p) => [p.x, p.z]);
                const farOk = (x, z, i) => used.every((q, j) => j === i || Math.hypot(x - q[0], z - q[1]) >= 2.6);
                const tryMove = (p, i, c) => {
                  const angs = [Math.atan2(gzC - p.z, gxC - p.x), ...Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8)];
                  for (const dist of [0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2, 5.0]) {
                    for (const a of angs) {
                      const nx = p.x + Math.cos(a) * dist, nz = p.z + Math.sin(a) * dist;
                      if (okRoad(nx, nz, c) && onGrass(nx, nz) && farOk(nx, nz, i)) return { ...p, x: nx, z: nz };
                    }
                  }
                  return null;
                };
                const cleaned = [];
                groveCandidates.forEach((p, i) => {
                  if (okRoad(p.x, p.z, 2.4) && onGrass(p.x, p.z)) { cleaned.push(p); return; }
                  let found = tryMove(p, i, 2.4);
                  if (!found && okRoad(p.x, p.z, 1.8) && onGrass(p.x, p.z)) { cleaned.push(p); return; }
                  if (!found) found = tryMove(p, i, 1.8);
                  if (found) { treeClearStats.moved++; used[i] = [found.x, found.z]; cleaned.push(found); }
                  else { treeClearStats.dropped++; used[i] = [1e9, 1e9]; }
                });
                groveCandidates = cleaned;
              }
              let treeSeedIdx = 1;
              for (const p of groveCandidates) {
                const isConifer = rand() < 0.30;
                const sc = (p.s || 1.0) * (isConifer ? 0.95 : 0.85) * (0.85 + rand() * 0.30);
                const yaw = rand() * Math.PI * 2;
                const syRatio = 0.92 + rand() * 0.18;
                treeItems.push({
                  x: p.x, y: 3.0, z: p.z, ty: isConifer ? 1 : 0,
                  inst8: [p.x, p.y || 0, p.z, yaw, (treeSeedIdx++) * 1.37 + p.x * 0.31, syRatio, 0.0, sc],
                });
              }
              // Outer park & boulevard greenbelt trees derived dynamically from `plan.park` & `plan.roads` (marked isOuter = 1.0)
              const pkOutline = Array.isArray(plan.park?.outline) && plan.park.outline.length >= 3 ? plan.park.outline : null;
              let pkBox = null;
              if (pkOutline) {
                let px0 = Infinity, px1 = -Infinity, pz0 = Infinity, pz1 = -Infinity;
                for (const pt of pkOutline) {
                  px0 = Math.min(px0, pt[0]); px1 = Math.max(px1, pt[0]);
                  pz0 = Math.min(pz0, pt[1]); pz1 = Math.max(pz1, pt[1]);
                }
                pkBox = [px0, px1, pz0, pz1];
              }
              const roadGreenAxes = [];
              for (const rd of (plan.roads || [])) {
                const alongX = rd.axis === "x", dir = Number(rd.dir || 1), c0 = Number(rd.c0 || 0);
                for (const gs of (rd.strips || []).filter((st) => st[2] === "green")) {
                  roadGreenAxes.push({ alongX, off: c0 + dir * ((gs[0] + gs[1]) * 0.5), from: Math.max(-950, Number(rd.from ?? -950)), to: Math.min(1000, Number(rd.to ?? 1000)) });
                }
              }
              const outerTreeCnt = (pkBox || roadGreenAxes.length) ? (tier === "low" ? 55 : (tier === "mid" ? 120 : 210)) : 0;
              let tPlaced = 0, tTries = 0;
              while (tPlaced < outerTreeCnt && tTries++ < outerTreeCnt * 12) {
                let tx, tz;
                if (pkBox && (!roadGreenAxes.length || tPlaced < outerTreeCnt * 0.55)) {
                  tx = pkBox[0] + rand() * (pkBox[1] - pkBox[0]);
                  tz = pkBox[2] + rand() * (pkBox[3] - pkBox[2]);
                  if (!inPark(tx, tz) || inLake(tx, tz) || inLake(tx + 5, tz) || inLake(tx - 5, tz) || inLake(tx, tz + 5) || inLake(tx, tz - 5)) continue;
                } else if (roadGreenAxes.length) {
                  const ga = roadGreenAxes[Math.floor(rand() * roadGreenAxes.length)];
                  const sVal = ga.from + rand() * Math.max(10, ga.to - ga.from);
                  tx = ga.alongX ? sVal : ga.off;
                  tz = ga.alongX ? ga.off : sVal;
                } else break;
                if (inSite(tx, tz, 4) || inRes(tx, tz, 4)) continue;
                const isConifer = tPlaced % 3 === 0;
                const sc = 1.15 + rand() * 0.55;
                treeItems.push({
                  x: tx, y: 3.0, z: tz, ty: isConifer ? 1 : 0,
                  inst8: [tx, -0.15, tz, rand() * Math.PI * 2, (treeSeedIdx++) * 1.71, 0.94 + rand() * 0.16, 1.0, sc],
                });
                tPlaced++;
              }
            }

            const carItems = [];
            const CAR_COLORS_V3 = [
              [0.27, [0.86, 0.87, 0.86]], [0.20, [0.56, 0.58, 0.60]], [0.16, [0.24, 0.25, 0.27]],
              [0.17, [0.04, 0.045, 0.05]], [0.08, [0.08, 0.13, 0.24]], [0.05, [0.30, 0.06, 0.06]], [0.07, [0.62, 0.55, 0.42]],
            ];
            const pickCarColor = () => {
              const r = rand(); let acc = 0;
              for (const [w, c] of CAR_COLORS_V3) { acc += w; if (r < acc) return c; }
              return CAR_COLORS_V3[0][1];
            };
            if (pSpec.carsEnabled !== false) {
              // 1) Extract authentic parking stalls from GLB `parking` (`_line` + `_asphalt` + back-to-back inferred stalls)
              const lotGroups = new Map();
              for (const d of entry.draws) {
                if (d.ancKind === "parking" && d.lotKey && d.rawPos) {
                  if (!lotGroups.has(d.lotKey)) lotGroups.set(d.lotKey, { lines: [], asphalts: [] });
                  if (/line/i.test(d.matName)) lotGroups.get(d.lotKey).lines.push(d);
                  else if (/asphalt/i.test(d.matName)) lotGroups.get(d.lotKey).asphalts.push(d);
                }
              }
              const stalls = [];
              for (const [lk, lot] of lotGroups.entries()) {
                if (!lot.lines.length || !lot.asphalts.length) continue;
                const lineBoxes = boxesOfDraws(lot.lines).map((b) => {
                  const dx = b[2] - b[0], dz = b[3] - b[1], alongZ = dz > dx;
                  return { cx: (b[0] + b[2]) * 0.5, cz: (b[1] + b[3]) * 0.5, len: Math.max(dx, dz), alongZ, y: b[4] };
                }).filter((l) => l.len > 2.0);
                const poly = lot.asphalts.flatMap((d) => topTrisOf(worldTrisOfDraw(d)));
                if (!poly.length || !lineBoxes.length) continue;
                const yTop = Math.max(...poly.map((t) => t[6]));
                const rows = new Map();
                for (const l of lineBoxes) {
                  const rk = (l.alongZ ? "z" : "x") + Math.round((l.alongZ ? l.cz : l.cx) * 2);
                  if (!rows.has(rk)) rows.set(rk, []);
                  rows.get(rk).push(l);
                }
                const rowInfo = [];
                for (const [rk, ls] of rows.entries()) {
                  const alongZ = rk[0] === "z";
                  ls.sort((a, b) => (alongZ ? a.cx - b.cx : a.cz - b.cz));
                  const depth = ls[0].len, u = alongZ ? ls[0].cz : ls[0].cx;
                  let pitch = 0;
                  for (let i = 1; i < ls.length; i++) {
                    const v0 = alongZ ? ls[i - 1].cx : ls[i - 1].cz, v1 = alongZ ? ls[i].cx : ls[i].cz;
                    const gap = v1 - v0;
                    if (gap > 2.2 && gap < 3.8) { pitch = gap; stalls.push({ alongZ, u, v: (v0 + v1) * 0.5, depth, y: yTop, isOuter: false }); }
                  }
                  rowInfo.push({ alongZ, u, depth, pitch: pitch || 3.1 });
                }
                if (rowInfo.length) {
                  const r0 = rowInfo[0], alongZ = r0.alongZ;
                  let minAX = Infinity, maxAX = -Infinity, minAZ = Infinity, maxAZ = -Infinity;
                  for (const T of poly) {
                    minAX = Math.min(minAX, T[0], T[2], T[4]); maxAX = Math.max(maxAX, T[0], T[2], T[4]);
                    minAZ = Math.min(minAZ, T[1], T[3], T[5]); maxAZ = Math.max(maxAZ, T[1], T[3], T[5]);
                  }
                  const uMin = alongZ ? minAZ : minAX, uMax = alongZ ? maxAZ : maxAX, aisle = 6.0, D = r0.depth;
                  const occ = rowInfo.filter((r) => r.alongZ === alongZ).map((r) => [r.u - D * 0.5, r.u + D * 0.5]).sort((a, b) => a[0] - b[0]);
                  const free = []; let cur = uMin;
                  for (const [a, b] of occ) { if (a > cur) free.push([cur, a]); cur = Math.max(cur, b); }
                  if (uMax > cur) free.push([cur, uMax]);
                  for (const [a, b] of free) {
                    const len = b - a, n = Math.floor((len - aisle) / (2 * D + aisle));
                    if (n < 1) continue;
                    const gap = (len - n * 2 * D) / (n + 1);
                    for (let i = 0; i < n; i++) {
                      for (const side of [0, 1]) {
                        const u = a + gap * (i + 1) + 2 * D * i + D * (side + 0.5);
                        const vStart = (alongZ ? minAX : minAZ) + 1.2 + r0.pitch * 0.5;
                        const vEnd = (alongZ ? maxAX : maxAZ) - 1.2;
                        for (let v = vStart; v < vEnd; v += r0.pitch) {
                          const corners = [[-r0.pitch * 0.5, -D * 0.5], [r0.pitch * 0.5, -D * 0.5], [-r0.pitch * 0.5, D * 0.5], [r0.pitch * 0.5, D * 0.5]]
                            .map(([dv, du]) => (alongZ ? [v + dv, u + du] : [u + du, v + dv]));
                          if (corners.every(([qx, qz]) => inPolyXZ(qx, qz, poly))) {
                            stalls.push({ alongZ, u, v, depth: D, y: yTop, isOuter: false, inferred: true });
                          }
                        }
                      }
                    }
                  }
                }
              }
              if (!stalls.length) {
                const sxBase = pv.minX + 16, szBase = pv.minZ + 10;
                for (let ci = 0; ci < 8; ci++) {
                  stalls.push({ alongZ: true, u: szBase, v: sxBase + ci * 3.1, depth: 4.8, y: 0.02, isOuter: false });
                }
              }
              // Outer boulevard & street-side parked cars derived dynamically from `plan.roads` side lanes
              for (const rd of (plan.roads || [])) {
                const alongX = rd.axis === "x", dir = Number(rd.dir || 1), c0 = Number(rd.c0 || 0);
                const sideStrips = (rd.strips || []).filter((st) => st[2] === "asphalt" && Number(st[3] || 2) <= 2);
                sideStrips.forEach((ss, si) => {
                  const laneC = c0 + dir * (si === 0 ? (ss[0] + 2.4) : (ss[1] - 2.4));
                  const sFrom = Math.max(-320, Number(rd.from ?? -320) + 60);
                  const sTo = Math.min(360, Number(rd.to ?? 360) - 40);
                  for (let pos = sFrom, cnt = 0; pos <= sTo && cnt < 10; pos += (52 + si * 4), cnt++) {
                    if ((rd.gaps || []).some(([g0, g1]) => pos >= g0 - 8 && pos <= g1 + 8)) continue;
                    const x = alongX ? pos : laneC, z = alongX ? laneC : pos;
                    stalls.push({ alongZ: !alongX, u: !alongX ? z : x, v: !alongX ? x : z, depth: 4.8, y: -0.26, isOuter: true });
                  }
                });
              }
              const fillRate = tier === "low" ? 0.45 : 0.60;
              for (const st of stalls) {
                if (rand() >= fillRate) continue;
                const isSuv = rand() >= 0.72;
                const flip = rand() < 0.60;
                const col = pickCarColor();
                const jit = (rand() - 0.5) * 0.24, rot = (rand() - 0.5) * 0.06;
                const yaw = (st.alongZ ? -Math.PI * 0.5 : 0.0) + (flip ? Math.PI : 0.0) + rot;
                const cxCar = st.alongZ ? (st.v + jit * 0.4) : (st.u + jit);
                const czCar = st.alongZ ? (st.u + jit) : (st.v + jit * 0.4);
                carItems.push({
                  x: cxCar, y: st.y + 0.8, z: czCar, ty: isSuv ? 1 : 0,
                  inst8: [cxCar, st.y, czCar, yaw, col[0], col[1], col[2], st.isOuter ? -1.0 : 1.0],
                });
              }
            }

            entry.lodProps = {
              treeItems,
              carItems,
              lastTreeLod: new Int8Array(treeItems.length).fill(-1),
              lastCarLod: new Int8Array(carItems.length).fill(-1),
              lastCamM: [1e9, 0, 0],
              lastRelodMs: -1e9,
              lastTier: "",
              stats: { trees: treeItems.length, cars: carItems.length, ...treeClearStats },
            };
            this._updateCampusPropsLod(entry.lodProps, [205, 70, 250], tier, true);

            if (pSpec.streetLampsEnabled !== false) {
              const addLamp = (lx, lz, nx, nz) => {
                lampPoles.addCylinderY(lx, 0, lz, 0.09, 0.06, 6.2, 5, false);
                lampPoles.addBox(lx + nx * 0.6, 6.12, lz + nz * 0.6, Math.abs(nx) ? 1.2 : 0.1, 0.08, Math.abs(nz) ? 1.2 : 0.1);
                lampHeads.addBox(lx + nx * 1.15, 6.02, lz + nz * 1.15, 0.46, 0.12, 0.28);
                lampPools.addFlatRectXZ(lx + nx * 1.3 - 11.0, lz + nz * 1.3 - 11.0, lx + nx * 1.3 + 11.0, lz + nz * 1.3 + 11.0, 0.05);
              };
              for (let x = pv.minX + 8; x <= pv.maxX - 8; x += 26) {
                addLamp(x, pv.maxZ + 1.8, 0, 1);
                addLamp(x, pv.minZ - 1.8, 0, -1);
              }
              for (let z = pv.minZ + 8; z <= pv.maxZ - 8; z += 26) {
                addLamp(pv.maxX + 1.8, z, 1, 0);
                addLamp(12, z, -1, 0);
              }
              for (const rd of (plan.roads || [])) {
                const alongX = rd.axis === "x", dir = Number(rd.dir || 1), c0 = Number(rd.c0 || 0);
                const greenStrips = (rd.strips || []).filter((st) => st[2] === "green");
                for (let sPos = Math.max(-520, Number(rd.from ?? -520)); sPos <= Math.min(520, Number(rd.to ?? 520)); sPos += 56) {
                  if ((rd.gaps || []).some(([g0, g1]) => sPos >= g0 - 4 && sPos <= g1 + 4)) continue;
                  greenStrips.forEach((gs, gi) => {
                    const off = c0 + dir * ((gs[0] + gs[1]) * 0.5);
                    const sgn = gi === 0 ? 1 : -1;
                    if (alongX) addLamp(sPos, off, 0, sgn);
                    else addLamp(off, sPos, sgn, 0);
                  });
                }
              }
            }

            const pushIf = (b, opt) => { const d = b.upload(gl, this, normMat, opt); if (d) entry.proceduralDraws.push(d); };
            pushIf(basinGround, { baseColor: [0.38, 0.40, 0.36, 1.0], roughness: 0.95, matKind: 5, isGroundPlane: true, isOuterCity: true, castsShadow: false });
            pushIf(mtnBuilder, { baseColor: [0.34, 0.38, 0.42, 1.0], roughness: 0.98, matKind: 6, isMountains: true, castsShadow: false });
            pushIf(roadAsphalt2, { baseColor: [0.15, 0.16, 0.18, 1.0], roughness: 0.90, matKind: 3, winRate: 2.0, isOuterCity: true, decalOffset: -1 });
            pushIf(roadAsphalt3, { baseColor: [0.14, 0.15, 0.17, 1.0], roughness: 0.90, matKind: 3, winRate: 3.0, isOuterCity: true, decalOffset: -1 });
            pushIf(roadBike, { baseColor: [0.32, 0.21, 0.19, 1.0], roughness: 0.88, matKind: 9, isOuterCity: true, decalOffset: -1 });
            pushIf(roadWalk, { baseColor: [0.54, 0.53, 0.50, 1.0], roughness: 0.88, matKind: 9, isOuterCity: true, decalOffset: -2 });
            pushIf(roadMedian, { baseColor: [0.62, 0.61, 0.58, 1.0], roughness: 0.85, isOuterCity: true, decalOffset: -2 });
            pushIf(roadGreen, { baseColor: [0.26, 0.44, 0.21, 1.0], roughness: 0.94, matKind: 9, isGrassSurf: true, isOuterCity: true, decalOffset: -2 });
            pushIf(parkLawn, { baseColor: [0.27, 0.47, 0.22, 1.0], roughness: 0.94, matKind: 9, isGrassSurf: true, decalOffset: -1 });
            pushIf(parkWater, { baseColor: [0.07, 0.18, 0.24, 0.96], roughness: 0.04, matKind: 2, decalOffset: -3 });
            pushIf(viaductConc, { baseColor: [0.52, 0.52, 0.50, 1.0], roughness: 0.78, isOuterCity: true, castsShadow: true });
            pushIf(viaductDark, { baseColor: [0.36, 0.37, 0.36, 1.0], roughness: 0.82, isOuterCity: true, castsShadow: true });
            pushIf(wallBody, { baseColor: [0.72, 0.70, 0.66, 1.0], roughness: 0.85, castsShadow: true });
            pushIf(wallCope, { baseColor: [0.45, 0.30, 0.25, 1.0], roughness: 0.80, castsShadow: true });
            pushIf(cityBuilder, { baseColor: [0.62, 0.63, 0.64, 1.0], roughness: 0.76, matKind: 7, isOuterCity: true, castsShadow: true });
            pushIf(glowRing, { baseColor: [0.16, 0.78, 0.98, 0.48], emissive: [0.16, 0.72, 0.98], roughness: 0.25, isBoundaryGlow: true });
            pushIf(lampPoles, { baseColor: [0.26, 0.30, 0.35, 1.0], roughness: 0.52 });
            pushIf(lampHeads, { baseColor: [0.98, 0.86, 0.64, 1.0], roughness: 0.22, isLampHead: true });
            pushIf(lampPools, { baseColor: [1.0, 0.72, 0.42, 0.28], emissive: [0.92, 0.64, 0.32], roughness: 0.9, isLampPool: true, decalOffset: -4 });
          }
        }
      }
      _drawFloorSliceVolume(vp, slice) {
        const gl = this.gl; if (!gl || !slice) return;
        const b = this._createMeshBuilder();
        const pad = 0.025;
        const cx = (slice.min[0] + slice.max[0]) * 0.5, cy = (slice.min[1] + slice.max[1]) * 0.5, cz = (slice.min[2] + slice.max[2]) * 0.5;
        const sx = (slice.max[0] - slice.min[0]) + pad * 2, sy = Math.max(0.035, slice.max[1] - slice.min[1]), sz = (slice.max[2] - slice.min[2]) + pad * 2;
        b.addBox(cx, cy, cz, sx, sy, sz);
        const temp = b.upload(gl, this, this._mat4Identity(), { baseColor: [0.28, 0.84, 1.0, 0.24], emissive: [0.14, 0.58, 0.88] });
        if (!temp) return;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniformMatrix4fv(this.uMvp, false, vp);
        gl.uniformMatrix4fv(this.uModel, false, temp.normWorld);
        gl.uniform1f(this.uPipeLook, 0.0);
        gl.uniform1f(this.uFlowMode, 0.0);
        gl.uniform1f(this.uHasPipeArc, 0.0);
        gl.uniform1f(this.uMatKind, 0.0);
        gl.uniform1f(this.uRoofMaskOn, 0.0);
        gl.uniform1f(this.uHasTex, 0.0);
        gl.uniform4fv(this.uBaseColor, temp.baseColor);
        gl.uniform3fv(this.uEmissive, temp.emissive);
        gl.bindVertexArray(temp.vao);
        gl.drawElements(gl.TRIANGLES, temp.idxCount, temp.idxType, 0);
        gl.bindVertexArray(null);
        gl.deleteBuffer(temp.posBuf); gl.deleteBuffer(temp.normBuf); gl.deleteBuffer(temp.idxBuf); gl.deleteVertexArray(temp.vao);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      _mat4Ortho(l, r, b, t, n, f) {
        return new Float32Array([
          2 / (r - l), 0, 0, 0,
          0, 2 / (t - b), 0, 0,
          0, 0, -2 / (f - n), 0,
          -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1,
        ]);
      }
      getActiveEntry() {
        return this.activeKey ? this.lruCache.get(this.activeKey) : null;
      }
      getActiveBuildings() {
        const entry = this.activeKey ? this.lruCache.get(this.activeKey) : null;
        return entry?.buildings || [];
      }
      hasActivePipes() {
        const entry = this.activeKey ? this.lruCache.get(this.activeKey) : null;
        return Boolean(entry?.hasPipes);
      }
      modelPosToNorm(mx, my, mz) {
        const nt = this.getActiveEntry()?.normTransform || this.loaderNormHint;
        if (!nt) return [mx, my, mz];
        return [(mx - nt.cx) * nt.s, (my - nt.cy) * nt.s, (mz - nt.cz) * nt.s];
      }
      render(proj, view, w, h, hoveredNodeName = null, eyePos = [0, 3, 6], showPipes = true, pipeLook = "solid", isolatedKey = null, pipeFlowEnabled = true, invVP = null, envThemeKey = "blueprint", envAtmosphere = null, activeFloorSlice = null, statusFilter = "all") {
        const gl = this.gl; if (!gl) return;
        const entry = this.activeKey ? this.lruCache.get(this.activeKey) : null;
        const ov = this.loaderOverlayState;
        if (!entry && !(ov && ov.active)) return;
        if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
        if (ov && ov.active && (!entry || (ov.veil ?? 0) >= 0.999)) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, w, h);
          gl.clearColor(0.027, 0.043, 0.071, 1.0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          const vpFast = mat4Mul(proj, view);
          this.lastDrawCalls = this._renderLoaderVeilAndLines(vpFast, performance.now() / 1000);
          gl.bindVertexArray(null);
          return;
        }
        const baseTheme = CANVAS_ENV_THEMES[envThemeKey] || CANVAS_ENV_THEMES.blueprint;
        const atm = envAtmosphere || {};
        const isPhysAtm = Boolean(atm.isPhysicalAtm);
        const zenith = atm.zenith || baseTheme.zenith;
        const horizon = atm.horizon || baseTheme.horizon;
        const horizonSun = atm.horizonSun || atm.glow || baseTheme.glow;
        const nadir = atm.nadir || baseTheme.nadir;
        const glow = atm.glow || baseTheme.glow;
        const nebula = atm.nebula || baseTheme.nebula;
        const sunDir = atm.sunDir || baseTheme.sunDir;
        const moonDir = atm.moonDir || [0.413, 0.565, 0.715];
        const sunColor = atm.sunColor || baseTheme.sunColor || [1.0, 0.98, 0.95];
        const sunIntensity = isPhysAtm ? (atm.sunIntensity ?? 2.2) : 1.0;
        const moonIntensity = isPhysAtm ? (atm.moonIntensity ?? 0.0) : 0.0;
        const hemiSky = atm.hemiSky || baseTheme.hemiSky;
        const hemiGround = atm.hemiGround || baseTheme.hemiGround;
        const hemiIntensity = isPhysAtm ? (atm.hemiIntensity ?? 0.6) : 0.66;
        const exposure = isPhysAtm ? (atm.exposure ?? 1.0) : 1.0;
        const saturation = isPhysAtm ? (atm.saturation ?? 1.0) : 1.0;
        const starAmt = atm.starAmt !== undefined ? atm.starAmt : baseTheme.starAmt;
        const cloudAmt = atm.cloudAmt || 0.0;
        const cloudStratus = atm.cloudStratus || 0.0;
        const cloudStorm = atm.cloudStorm || 0.0;
        const cityGlow = atm.cityGlow || 0.0;
        const fogMurk = atm.fogMurk || 0.0;
        const flashVal = atm.flash || 0.0;
        const fogColor = atm.fogColor || horizon;
        const fogDensity = atm.fogDensity || 0.0;
        const bldFog = atm.bldFog ?? 0.55;
        const wetness = atm.wetness || 0.0;
        const snowCover = atm.snowCover || 0.0;
        const windowLit = atm.windowLit || 0.0;
        const streetLights = atm.streetLights || 0.0;
        const nightLit = atm.nightLit || 0.0;
        const grassColor = atm.grassColor || [0.28, 0.48, 0.21];
        const foliageColor = atm.foliageColor || [0.20, 0.55, 0.19];
        const skyRefl = atm.skyRefl || [horizon[0] * 0.6, horizon[1] * 0.6, horizon[2] * 0.65];
        const windAmt = atm.wind || 0.15;
        const windVec = atm.windVec || [0.35, -0.25];

        const nowSec = performance.now() * 0.001;
        const dt = Math.min(0.08, Math.max(0.001, nowSec - (this._lastSec || nowSec)));
        this._lastSec = nowSec;
        const vp = mat4Mul(proj, view);
        const effInvVP = invVP || mat4Invert(vp);
        const allDraws = [...(entry.proceduralDraws || []), ...entry.draws];
        const hasSurroundings = (entry.proceduralDraws || []).some((d) => !d.isMezzanineDeck);

        // 0) Real-Time 2048x2048 Directional Sun/Moon Shadow Map Pass (`PCF Soft Shadows`)
        let shadowEnabled = 0.0;
        let lightVp = this._mat4Identity();
        if ((isPhysAtm ? hasSurroundings : true) && !entry.isSplat && this.shadowFbo && this.shadowProg && this.hostState.renderTier !== "low") {
          const useMoon = sunIntensity <= 0.04 && moonIntensity > 0.04;
          const rawL = useMoon ? moonDir : sunDir;
          const ly = Math.max(0.22, rawL[1]);
          const lLen = Math.hypot(rawL[0], ly, rawL[2]) || 1;
          const lx = rawL[0] / lLen, lz = rawL[2] / lLen, lny = ly / lLen;
          const scx = this.hostState.cam.tx, scz = this.hostState.cam.tz;
          const lView = mat4LookAt([scx + lx * 16.0, lny * 16.0, scz + lz * 16.0], [scx, 0.0, scz], [0, 1, 0]);
          const ext = Math.min(8.5, Math.max(4.4, this.hostState.cam.dist * 0.62));
          const lProj = this._mat4Ortho(-ext, ext, -ext, ext, 1.0, 36.0);
          lightVp = mat4Mul(lProj, lView);

          gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
          gl.viewport(0, 0, this.shadowSize, this.shadowSize);
          gl.depthMask(true);
          gl.enable(gl.DEPTH_TEST);
          gl.disable(gl.BLEND);
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(2.2, 4.0);
          gl.clear(gl.DEPTH_BUFFER_BIT);
          const ntS = entry.normTransform || { cx: 0, cy: 0, cz: 0, s: 1, normMat: this._mat4Identity() };
          if (entry.lodProps && !isolatedKey) {
            const invS = 1.0 / Math.max(ntS.s || 1, 1e-5);
            this._updateCampusPropsLod(entry.lodProps, [eyePos[0] * invS + ntS.cx, eyePos[1] * invS + ntS.cy, eyePos[2] * invS + ntS.cz], this.hostState.renderTier);
          }
          gl.useProgram(this.shadowProg);
          gl.uniform3f(this.uShadNormCenter, ntS.cx, ntS.cy, ntS.cz);
          gl.uniform1f(this.uShadNormScale, ntS.s);
          for (const d of allDraws) {
            if (d.hiddenByEnv || d.castsShadow === false || d.isGroundPlane || d.isMountains || d.isBoundaryGlow || d.isLampPool) continue;
            if (isolatedKey && d.equipKey !== isolatedKey) continue;
            if (d.roofMask) {
              gl.uniform1f(this.uShadRoofMaskOn, 1.0);
              gl.uniform1f(this.uShadRoofMaskY, d.roofMask.yAbove);
              gl.uniform4fv(this.uShadRoofMaskR0, d.roofMask.r0);
              gl.uniform4fv(this.uShadRoofMaskR1, d.roofMask.r1);
            } else {
              gl.uniform1f(this.uShadRoofMaskOn, 0.0);
            }
            gl.uniformMatrix4fv(this.uShadMvp, false, mat4Mul(lightVp, d.normWorld));
            gl.uniformMatrix4fv(this.uShadModel, false, d.normWorld);
            gl.bindVertexArray(d.vao);
            if (d.idxBuf) gl.drawElements(gl.TRIANGLES, d.idxCount, d.idxType, 0);
            else gl.drawArrays(gl.TRIANGLES, 0, d.idxCount);
          }
          if (entry.lodProps && !isolatedKey && this.propShadProg && this._propProtos) {
            gl.useProgram(this.propShadProg);
            gl.uniformMatrix4fv(this.uPropShadVp, false, lightVp);
            gl.uniformMatrix4fv(this.uPropShadNorm, false, ntS.normMat || this._mat4Identity());
            gl.uniform1f(this.uPropShadTime, nowSec);
            gl.uniform1f(this.uPropShadWind, windAmt);
            for (let ty = 0; ty < 2; ty++) {
              for (let l = 0; l < 2; l++) {
                const pr = this._propProtos.trees[ty][l];
                if (pr && pr.count > 0) {
                  gl.bindVertexArray(pr.vao);
                  gl.drawElementsInstanced(gl.TRIANGLES, pr.idxCount, gl.UNSIGNED_SHORT, 0, pr.count);
                }
              }
              if (this.hostState.renderTier === "high") {
                for (let l = 0; l < 3; l++) {
                  const prC = this._propProtos.cars[ty][l];
                  if (prC && prC.count > 0) {
                    gl.bindVertexArray(prC.vao);
                    gl.drawElementsInstanced(gl.TRIANGLES, prC.idxCount, gl.UNSIGNED_SHORT, 0, prC.count);
                  }
                }
              }
            }
          }
          gl.disable(gl.POLYGON_OFFSET_FILL);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          shadowEnabled = 1.0;
        }

        const useBloomPass = !entry.isSplat && this.hostState.renderTier !== "low" && this.hostState.bloomEnabled !== false && this._ensureBloomTargets(w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, useBloomPass ? this.bloomMsaaFbo : null);
        gl.viewport(0, 0, w, h);
        gl.clearColor(zenith[0], zenith[1], zenith[2], 1.0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        if (this.skyProg && effInvVP && !(baseTheme.flatBg && !isPhysAtm)) {
          gl.disable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.disable(gl.BLEND);
          gl.useProgram(this.skyProg);
          gl.bindVertexArray(this.skyVao);
          gl.uniformMatrix4fv(this.uSkyInvVP, false, effInvVP);
          gl.uniform3f(this.uSkyEyePos, eyePos[0], eyePos[1], eyePos[2]);
          gl.uniform1f(this.uSkyTime, nowSec);
          gl.uniform3fv(this.uSkyZenith, zenith);
          gl.uniform3fv(this.uSkyHorizon, horizon);
          gl.uniform3fv(this.uSkyHorizonSun, horizonSun);
          gl.uniform3fv(this.uSkyNadir, nadir);
          gl.uniform3fv(this.uSkyGlow, glow);
          gl.uniform3fv(this.uSkyNebula, nebula);
          gl.uniform3fv(this.uSkySunDir, sunDir);
          gl.uniform3fv(this.uSkySunCol, sunColor);
          gl.uniform3fv(this.uSkyMoonDir, moonDir);
          gl.uniform1f(this.uSkyStarAmt, starAmt);
          gl.uniform1f(this.uSkyCloudAmt, cloudAmt);
          gl.uniform1f(this.uSkyStratus, cloudStratus);
          gl.uniform1f(this.uSkyStorm, cloudStorm);
          gl.uniform1f(this.uSkyDay, isPhysAtm ? (atm.day ?? 1.0) : 1.0);
          gl.uniform1f(this.uSkyCityGlow, cityGlow);
          gl.uniform1f(this.uSkyMurk, fogMurk);
          gl.uniform3fv(this.uSkyFogCol, fogColor);
          gl.uniform1f(this.uSkyFlash, flashVal);
          gl.uniform2f(this.uSkyWind, windVec[0], windVec[1]);
          gl.uniform1f(this.uSkyPhysMode, isPhysAtm ? 1.0 : 0.0);
          gl.uniform1f(this.uSkyExposure, exposure);
          gl.uniform1f(this.uSkySaturation, saturation);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        const groundY = (entry.normMinY ?? -1.2) - 0.008;
        if (this.stageProg && eyePos[1] > groundY + 0.01 && !hasSurroundings) {
          const stageRad = isolatedKey ? Math.min(entry.normRadius || 3.0, 2.2) : (entry.normRadius || 3.0);
          const ntG = entry.normTransform || { minX: -15, maxX: 15, minZ: -15, maxZ: 15, s: 0.12 };
          const rawSpanM = Math.max(8.0, Math.max((ntG.maxX ?? 15) - (ntG.minX ?? -15), (ntG.maxZ ?? 15) - (ntG.minZ ?? -15)));
          const gridSizeM = isolatedKey ? Math.min(rawSpanM * 1.6, 14.0) : (rawSpanM * 1.6);
          const gridDivs = Math.max(8, Math.min(60, Math.round(gridSizeM)));
          const gridHalfSpan = gridSizeM * 0.5 * (ntG.s || 0.12);
          const gridStepNorm = (gridSizeM / gridDivs) * (ntG.s || 0.12);
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(this.stageProg);
          gl.bindVertexArray(this.stageVao);
          gl.uniformMatrix4fv(this.uStageVp, false, vp);
          gl.uniform1f(this.uStageGroundY, groundY);
          gl.uniform1f(this.uStageExtent, Math.max(stageRad * 4.5, gridHalfSpan * 1.25, 18.0));
          gl.uniform3f(this.uStageEyePos, eyePos[0], eyePos[1], eyePos[2]);
          gl.uniform1f(this.uStageRad, stageRad);
          gl.uniform1f(this.uStageTime, nowSec);
          gl.uniform3fv(this.uStageGridMinor, baseTheme.gridMinor);
          gl.uniform3fv(this.uStageGridMajor, baseTheme.gridMajor);
          gl.uniform3fv(this.uStageRing, baseTheme.ring);
          gl.uniform3fv(this.uStageShadowTint, baseTheme.shadowTint);
          gl.uniform1f(this.uStageSingleGrid, baseTheme.singleGrid || 0.0);
          if (this.uStageGridSpan) gl.uniform1f(this.uStageGridSpan, gridHalfSpan);
          if (this.uStageGridStep) gl.uniform1f(this.uStageGridStep, Math.max(0.015, gridStepNorm));
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        if (entry.isSplat && this.splatProg && entry.vao) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.useProgram(this.splatProg);
          gl.uniformMatrix4fv(this.uSplatProj, false, proj);
          gl.uniformMatrix4fv(this.uSplatView, false, view);
          gl.bindVertexArray(entry.vao);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, entry.splatCount);
          gl.bindVertexArray(null);
          gl.depthMask(true);
          return;
        }

        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
        if (!this._fanSlotAngles) this._fanSlotAngles = new Map();
        if (!this._fanSlotVels) this._fanSlotVels = new Map();
        if (this._flowPhase === undefined) this._flowPhase = 0;

        const hpDevs = typeof this.hostState.roleDevices === "function" ? this.hostState.roleDevices("heat_pump_units") : [];
        const unitStates = [];
        let anyUnitRunning = false;
        let allUnitStatesUnknown = true;
        for (let u = 0; u < Math.max(9, hpDevs.length); u++) {
          const ust = typeof resolveChillerUnitState === "function" ? resolveChillerUnitState(u, hpDevs) : { isFault: false, isRun: false, statusKey: "unknown" };
          unitStates.push(ust);
          if (ust.isRun) anyUnitRunning = true;
          if (ust.statusKey && ust.statusKey !== "unknown") allUnitStatesUnknown = false;
        }
        const equipStateCache = new Map();
        const getEquipState = (d) => {
          if (d.fanRole) {
            const rDevs = typeof this.hostState.roleDevices === "function" ? this.hostState.roleDevices(d.fanRole) : [];
            const rDev = rDevs[Math.max(0, d.fanRoleIdx)] || rDevs[0];
            return rDev ? this.hostState.resolveDeviceVisualState(rDev.id, rDev) : { isRun: anyUnitRunning, isFault: false, statusKey: anyUnitRunning ? "running" : "idle" };
          }
          if (d.fanUnitIdx >= 0 || d.ledUnitIdx >= 0 || d.chillerUnitIdx >= 0) {
            const idx = d.ledUnitIdx >= 0 ? d.ledUnitIdx : (d.fanUnitIdx >= 0 ? d.fanUnitIdx : d.chillerUnitIdx);
            return unitStates[idx] || { isRun: false, isFault: false, statusKey: "idle" };
          }
          const ek = d.equipKey;
          if (!ek) return null;
          if (equipStateCache.has(ek)) return equipStateCache.get(ek);
          const bMeta = entry.buildings.find((b) => b.nodeName === ek);
          const effMeta = typeof resolveEffectiveBuildingMeta === "function" ? this.hostState.resolveEffectiveBuildingMeta(bMeta) : bMeta;
          let st = null;
          if (effMeta?.deviceId) {
            st = this.hostState.resolveDeviceVisualState(effMeta.deviceId, this.hostState.telemetry[effMeta.deviceId]);
          } else if (effMeta && effMeta.hmiRole) {
            const rDevs = typeof this.hostState.roleDevices === "function" ? this.hostState.roleDevices(effMeta.hmiRole) : [];
            const dev = rDevs[effMeta.hmiIndex || 0] || rDevs[0];
            if (dev) st = this.hostState.resolveDeviceVisualState(dev.id, dev);
          }
          equipStateCache.set(ek, st);
          return st;
        };

        const fallbackPipeFlow = Boolean(entry.forcePipeFlow && allUnitStatesUnknown);
        if (pipeFlowEnabled && (anyUnitRunning || fallbackPipeFlow)) {
          this._flowPhase = (this._flowPhase + dt * 1.15) % 520.0;
        }

        const nt = entry.normTransform || { cx: 0, cy: 0, cz: 0, s: 1 };
        gl.useProgram(this.prog);
        gl.uniformMatrix4fv(this.uView, false, view);
        gl.uniform3f(this.uEyePos, eyePos[0], eyePos[1], eyePos[2]);
        gl.uniform1f(this.uTime, nowSec);
        gl.uniform1f(this.uFlowPhase, this._flowPhase);
        gl.uniform3fv(this.uHemiSky, hemiSky);
        gl.uniform3fv(this.uHemiGround, hemiGround);
        gl.uniform1f(this.uHemiIntensity, hemiIntensity);
        gl.uniform3fv(this.uSunDir, sunDir);
        gl.uniform3fv(this.uSunColor, sunColor);
        gl.uniform1f(this.uSunIntensity, sunIntensity);
        gl.uniform3fv(this.uMoonDir, moonDir);
        gl.uniform1f(this.uMoonIntensity, moonIntensity);
        gl.uniform1f(this.uPhysMode, isPhysAtm ? 1.0 : 0.0);
        gl.uniform1f(this.uExposure, exposure);
        gl.uniform1f(this.uSaturation, saturation);
        gl.uniform3fv(this.uFogColor, fogColor);
        gl.uniform1f(this.uFogDensity, fogDensity);
        gl.uniform1f(this.uBldFog, bldFog);
        gl.uniform1f(this.uWetness, wetness);
        gl.uniform1f(this.uSnowCover, snowCover);
        gl.uniform1f(this.uWindowLit, windowLit);
        gl.uniform1f(this.uNightLit, nightLit);
        gl.uniform1f(this.uWindAmt, windAmt);
        gl.uniform3fv(this.uGrassColor, grassColor);
        gl.uniform3fv(this.uFoliageColor, foliageColor);
        gl.uniform3fv(this.uSkyRefl, skyRefl);
        gl.uniform3f(this.uNormCenter, nt.cx, nt.cy, nt.cz);
        gl.uniform1f(this.uNormScale, nt.s);
        const ug = entry.urbanGrid || [0.0, 0.0, 160.0];
        if (this.uUrbanGrid) gl.uniform3f(this.uUrbanGrid, ug[0], ug[1], ug[2]);
        const gm = entry.groundMask || [-120.0, 120.0, -120.0, 120.0];
        if (this.uGroundMask) gl.uniform4f(this.uGroundMask, gm[0], gm[1], gm[2], gm[3]);
        gl.uniformMatrix4fv(this.uLightVp, false, lightVp);
        gl.uniform1f(this.uShadowOn, shadowEnabled);
        if (shadowEnabled > 0.5 && this.shadowTex) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
          gl.uniform1i(this.uShadowMap, 1);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(this.uTex, 0);

        const pipeLookVal = pipeLook === "cut" ? 2.0 : (pipeLook === "glass" ? 1.0 : 0.0);
        const glowLvl = this.hostState.boundaryGlowLevel || "strong";
        const glowScale = glowLvl === "off" ? 0.0 : (glowLvl === "weak" ? 0.42 : (glowLvl === "mid" ? 0.72 : 1.0));
        const baseDim = glowLvl === "strong" ? 0.76 : (glowLvl === "mid" ? 0.86 : (glowLvl === "weak" ? 0.94 : 1.0));
        const outerDim = Math.max(0.32, baseDim - (atm.outerNight || 0.0));
        let drawCalls = 0;

        for (const d of allDraws) {
          if (d.hiddenByEnv) continue;
          if (d.isBoundaryGlow && glowScale <= 0.01) continue;
          if (d.isLampPool && streetLights < 0.05) continue;
          if (isolatedKey) {
            if (d.isMezzanineDeck || d.isGroundPlane || d.isMountains) continue;
            if (d.equipKey !== isolatedKey) continue;
          }
          const isPipe = Boolean(d.isPipeBranch);
          if (isPipe && !showPipes) continue;
          if (isPipe && this.hostState.hiddenPipeMedia && d.pipeMediumKey && this.hostState.hiddenPipeMedia.has(d.pipeMediumKey)) continue;

          const uSt = getEquipState(d);
          const dimmedByFilter = statusFilter !== "all" && !isPipe && !d.isProcedural && d.equipKey && (!uSt || uSt.statusKey !== statusFilter);

          if (d.isGroundPlane) {
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(2.5, 6.0);
          } else if (d.decalOffset) {
            gl.enable(gl.POLYGON_OFFSET_FILL);
            gl.polygonOffset(d.decalOffset, d.decalOffset * 2.0);
          } else {
            gl.disable(gl.POLYGON_OFFSET_FILL);
          }

          if ((isPipe && pipeLookVal > 0.5) || d.isLampPool || d.isBoundaryGlow || d.matKind === 2 || dimmedByFilter || (d.baseColor && d.baseColor[3] < 0.985)) {
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.SRC_ALPHA, d.isLampPool ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
            gl.depthMask(isPipe && pipeLookVal > 1.5);
            if (isPipe && pipeLookVal > 1.5) gl.disable(gl.CULL_FACE);
          } else {
            gl.disable(gl.BLEND);
            gl.depthMask(true);
          }

          let modelMat = d.normWorld;
          if (d.fanPivot && d.fanSlotKey) {
            let baseAng = this._fanSlotAngles.get(d.fanSlotKey);
            if (baseAng === undefined) {
              baseAng = ((d.fanUnitIdx >= 0 ? d.fanUnitIdx : 0) * 0.68) % (Math.PI * 2);
              this._fanSlotAngles.set(d.fanSlotKey, baseAng);
            }
            let curVel = this._fanSlotVels.get(d.fanSlotKey) || 0;
            let renderAng = baseAng;
            if (uSt?.isRun) {
              const targetVel = 11.6 + ((d.fanUnitIdx >= 0 ? d.fanUnitIdx : 0) % 4) * 0.55;
              curVel = curVel + (targetVel - curVel) * Math.min(1.0, dt * 5.2);
              baseAng = (baseAng + dt * curVel) % (Math.PI * 2);
              this._fanSlotAngles.set(d.fanSlotKey, baseAng);
              this._fanSlotVels.set(d.fanSlotKey, curVel);
              renderAng = baseAng;
            } else if (uSt?.isFault) {
              curVel = curVel * Math.exp(-dt * 7.5);
              if (curVel > 0.02) {
                baseAng = (baseAng + dt * curVel) % (Math.PI * 2);
                this._fanSlotAngles.set(d.fanSlotKey, baseAng);
              } else {
                curVel = 0;
              }
              this._fanSlotVels.set(d.fanSlotKey, curVel);
              const fPhase = (nowSec * 0.52 + (d.fanUnitIdx >= 0 ? d.fanUnitIdx * 0.31 : 0)) % 1.0;
              const stallJitter = fPhase < 0.28
                ? Math.sin((fPhase / 0.28) * Math.PI) * 0.24 + Math.sin(nowSec * 36.0) * 0.055
                : Math.sin(nowSec * 4.6) * 0.022;
              renderAng = baseAng + stallJitter;
            } else {
              if (curVel > 0.015) {
                curVel = curVel * Math.exp(-dt * 2.8);
                baseAng = (baseAng + dt * curVel) % (Math.PI * 2);
                this._fanSlotAngles.set(d.fanSlotKey, baseAng);
              } else {
                curVel = 0;
              }
              this._fanSlotVels.set(d.fanSlotKey, curVel);
              renderAng = baseAng;
            }
            if (renderAng !== 0) {
              const c = Math.cos(renderAng), sn = Math.sin(renderAng);
              const px = d.fanPivot[0], pz = d.fanPivot[2];
              const rotPiv = new Float32Array([
                c, 0, -sn, 0,
                0, 1, 0, 0,
                sn, 0, c, 0,
                px - c * px - sn * pz, 0, pz + sn * px - c * pz, 1
              ]);
              modelMat = mat4Mul(rotPiv, d.normWorld);
            }
          } else if (d.gaugePivot && d.gaugeSlotKey) {
            if (!this._gaugeSlotAngles) this._gaugeSlotAngles = new Map();
            const curG = this._gaugeSlotAngles.get(d.gaugeSlotKey) || 0;
            let phaseH = 0;
            for (let ci = 0; ci < d.gaugeSlotKey.length; ci++) phaseH = ((phaseH * 31) + d.gaugeSlotKey.charCodeAt(ci)) & 1023;
            const targetG = uSt?.isRun ? (0.17 + 0.042 * Math.sin(nowSec * 3.1 + phaseH * 0.13)) : 0.0;
            const nextG = curG + (targetG - curG) * Math.min(1.0, dt * 6.5);
            this._gaugeSlotAngles.set(d.gaugeSlotKey, nextG);
            if (Math.abs(nextG) > 0.001) {
              const ax = d.gaugeAxis || [0, 0, 1];
              const ux = ax[0], uy = ax[1], uz = ax[2];
              const c = Math.cos(nextG), sn = Math.sin(nextG), ic = 1.0 - c;
              const px = d.gaugePivot[0], py = d.gaugePivot[1], pz = d.gaugePivot[2];
              const r00 = c + ux * ux * ic,      r01 = uy * ux * ic + uz * sn, r02 = uz * ux * ic - uy * sn;
              const r10 = ux * uy * ic - uz * sn, r11 = c + uy * uy * ic,      r12 = uz * uy * ic + ux * sn;
              const r20 = ux * uz * ic + uy * sn, r21 = uy * uz * ic - ux * sn, r22 = c + uz * uz * ic;
              const rotG = new Float32Array([
                r00, r01, r02, 0,
                r10, r11, r12, 0,
                r20, r21, r22, 0,
                px - (r00 * px + r10 * py + r20 * pz),
                py - (r01 * px + r11 * py + r21 * pz),
                pz - (r02 * px + r12 * py + r22 * pz),
                1,
              ]);
              modelMat = mat4Mul(rotG, d.normWorld);
            }
          }

          gl.uniformMatrix4fv(this.uMvp, false, mat4Mul(vp, modelMat));
          gl.uniformMatrix4fv(this.uModel, false, modelMat);
          // 模型没给材质时的默认值：管道按金属管、设备机身按喷漆钢板，其他保持原样
          // 模型只带了默认材质（粗糙、非金属，看起来像灰塑料）时才替换：
          // 管道按金属管，设备机身按喷漆钢板。模型里写了真实材质的保持原样。
          let drawRough = d.roughness ?? 0.65;
          let drawMetal = d.metallic ?? 0.0;
          if (!d.glTex && drawMetal < 0.05 && drawRough >= 0.6) {
            if (isPipe) { drawRough = 0.36; drawMetal = 0.32; }
            else if (d.equipKey && !d.isProcedural && !d.isStatusLedMat) { drawRough = 0.46; drawMetal = 0.12; }
          }
          gl.uniform1f(this.uRoughness, drawRough);
          if (this.uMetallic) gl.uniform1f(this.uMetallic, drawMetal);
          gl.uniform1f(this.uPipeLook, isPipe ? pipeLookVal : 0.0);
          gl.uniform1f(this.uMatKind, d.matKind || 0.0);
          gl.uniform1f(this.uWinRate, d.winRate || 0.0);
          gl.uniform1f(this.uIsOuter, d.isOuterCity ? 1.0 : 0.0);
          gl.uniform1f(this.uOuterDim, d.isOuterCity ? outerDim : 1.0);
          gl.uniform1f(this.uIsGrass, d.isGrassSurf ? 1.0 : 0.0);
          if (d.roofMask) {
            gl.uniform1f(this.uRoofMaskOn, 1.0);
            gl.uniform1f(this.uRoofMaskY, d.roofMask.yAbove);
            gl.uniform4fv(this.uRoofMaskR0, d.roofMask.r0);
            gl.uniform4fv(this.uRoofMaskR1, d.roofMask.r1);
          } else {
            gl.uniform1f(this.uRoofMaskOn, 0.0);
          }

          const branchActive = d.pipeUnitIdx >= 0 ? Boolean(unitStates[d.pipeUnitIdx]?.isRun) : anyUnitRunning;
          const effFlowMode = (pipeFlowEnabled && (branchActive || fallbackPipeFlow) && isPipe) ? (d.flowMode || 0) : 0;
          gl.uniform1f(this.uFlowMode, effFlowMode);
          gl.uniform1f(this.uPipeLen, d.pipeLen || 1.5);
          gl.uniform1f(this.uHasPipeArc, (effFlowMode > 0.5 && d.hasPipeArc) ? 1.0 : 0.0);
          if (effFlowMode > 0.5 && d.hasPipeArc && d.pipeChev) {
            gl.uniform1f(this.uPipePeriod, d.pipePeriod || 1.2);
            gl.uniform4fv(this.uPipeChev, d.pipeChev);
          }
          if (d.glTex) {
            gl.bindTexture(gl.TEXTURE_2D, d.glTex);
            gl.uniform1f(this.uHasTex, 1.0);
          } else {
            gl.uniform1f(this.uHasTex, 0.0);
          }

          const faultPulse = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(nowSec * 6.5));
          if (dimmedByFilter) {
            gl.uniform4f(this.uBaseColor, d.baseColor[0] * 0.45, d.baseColor[1] * 0.48, d.baseColor[2] * 0.52, 0.16);
            gl.uniform3f(this.uEmissive, 0, 0, 0);
          } else if (d.isLampHead) {
            gl.uniform4fv(this.uBaseColor, d.baseColor);
            gl.uniform3f(this.uEmissive, streetLights * 1.45, streetLights * 1.05, streetLights * 0.58);
          } else if (d.isLampPool) {
            gl.uniform4f(this.uBaseColor, 1.0, 0.72, 0.42, streetLights * (0.16 + wetness * 0.14));
            gl.uniform3f(this.uEmissive, streetLights * 0.48, streetLights * 0.32, streetLights * 0.15);
          } else if (d.isStatusLedMat && uSt) {
            // 150 `status-sync.js` (`STATUS_STYLE`): restrained industrial status LEDs (#3CCF6A / #6ACAA3 / #39434C / #E05D61 / #F28C28 / #DCB084)
            // 颜色来自 device-status-palette，和标签、图例一致
            const led = deviceStatusLed(uSt.statusKey, faultPulse);
            gl.uniform4fv(this.uBaseColor, led.base);
            gl.uniform3fv(this.uEmissive, led.emissive);
          } else if (d.fanSlotKey && uSt) {
            if (uSt.isFault) {
              const led = deviceStatusLed(uSt.statusKey === "alarm" ? "alarm" : "fault", faultPulse);
              gl.uniform4fv(this.uBaseColor, led.base);
              gl.uniform3f(this.uEmissive, led.emissive[0] * 0.6, led.emissive[1] * 0.6, led.emissive[2] * 0.6);
            } else if (uSt.isRun) {
              gl.uniform4f(this.uBaseColor, 0.62, 0.89, 0.96, 1.0);
              gl.uniform3f(this.uEmissive, 0.03, 0.18, 0.19);
            } else {
              gl.uniform4f(this.uBaseColor, 0.29, 0.34, 0.41, 1.0);
              gl.uniform3f(this.uEmissive, 0.0, 0.0, 0.0);
            }
          } else if (d.isFanRim && uSt) {
            if (uSt.isFault) {
              const led = deviceStatusLed(uSt.statusKey === "alarm" ? "alarm" : "fault", faultPulse);
              gl.uniform4fv(this.uBaseColor, led.base);
              gl.uniform3f(this.uEmissive, led.emissive[0] * 0.6, led.emissive[1] * 0.6, led.emissive[2] * 0.6);
            } else if (uSt.isRun) {
              gl.uniform4f(this.uBaseColor, d.baseColor[0] * 0.90 + 0.04, d.baseColor[1] * 0.96 + 0.08, Math.min(1.0, d.baseColor[2] * 1.02 + 0.10), d.baseColor[3]);
              gl.uniform3f(this.uEmissive, 0.02, 0.12, 0.11);
            } else {
              gl.uniform4f(this.uBaseColor, 0.20, 0.24, 0.30, d.baseColor[3]);
              gl.uniform3f(this.uEmissive, 0.0, 0.0, 0.0);
            }
          } else if (d.chillerUnitIdx >= 0 && uSt && !isPipe) {
            if (uSt.isFault) {
              const fk = uSt.statusKey === "alarm" ? "alarm" : "fault";
              if (d.matName === "display") {
                const led = deviceStatusLed(fk, faultPulse);
                gl.uniform4fv(this.uBaseColor, led.base);
                gl.uniform3fv(this.uEmissive, led.emissive);
              } else {
                const tint = deviceStatusBodyTint(fk, d.baseColor, faultPulse);
                gl.uniform4fv(this.uBaseColor, tint.base);
                gl.uniform3fv(this.uEmissive, tint.emissive);
              }
            } else if (!uSt.isRun) {
              const isDisp = d.matName === "display";
              gl.uniform4f(
                this.uBaseColor,
                isDisp ? 0.11 : d.baseColor[0] * 0.44,
                isDisp ? 0.14 : d.baseColor[1] * 0.49,
                isDisp ? 0.18 : d.baseColor[2] * 0.58,
                d.baseColor[3],
              );
              gl.uniform3f(this.uEmissive, 0.0, 0.0, 0.0);
            } else if (d.matName === "display") {
              gl.uniform4f(this.uBaseColor, 0.14, 0.76, 0.52, 1.0);
              gl.uniform3f(this.uEmissive, 0.06, 0.36, 0.22);
            } else {
              gl.uniform4fv(this.uBaseColor, d.baseColor);
              gl.uniform3fv(this.uEmissive, d.emissive);
            }
          } else if (uSt && d.equipKey && !isPipe && !d.isProcedural && d.baseColor && deviceStatusBodyTint(uSt.statusKey, d.baseColor, faultPulse)) {
            // 任意项目里绑定了设备的模型（水泵、冷却塔、锅炉等）都按工况着色，不再只认热泵机组
            const tint = deviceStatusBodyTint(uSt.statusKey, d.baseColor, faultPulse);
            gl.uniform4fv(this.uBaseColor, tint.base);
            gl.uniform3f(this.uEmissive, d.emissive[0] + tint.emissive[0], d.emissive[1] + tint.emissive[1], d.emissive[2] + tint.emissive[2]);
          } else if (hasSurroundings && !this.activeLineArt && hoveredNodeName && d.nodeName === hoveredNodeName) {
            const hPulse = 0.82 + 0.18 * (0.5 + 0.5 * Math.sin(nowSec * 4.2));
            gl.uniform4f(this.uBaseColor, Math.min(1.12, d.baseColor[0] * 1.08), Math.min(1.14, d.baseColor[1] * 1.10), Math.min(1.16, d.baseColor[2] * 1.12), d.baseColor[3]);
            gl.uniform3f(this.uEmissive, d.emissive[0] + 0.04 * hPulse, d.emissive[1] + 0.14 * hPulse, d.emissive[2] + 0.20 * hPulse);
          } else if (d.isBoundaryGlow) {
            const bPulse = 0.78 + 0.22 * (0.5 + 0.5 * Math.sin(nowSec * 2.4));
            const dayDim = isPhysAtm ? (1.0 - 0.55 * (atm.day || 0)) : 1.0;
            gl.uniform4f(this.uBaseColor, d.baseColor[0], d.baseColor[1], d.baseColor[2], d.baseColor[3] * glowScale * dayDim);
            gl.uniform3f(this.uEmissive, d.emissive[0] * glowScale * bPulse * dayDim, d.emissive[1] * glowScale * bPulse * dayDim, d.emissive[2] * glowScale * bPulse * dayDim);
          } else {
            gl.uniform4fv(this.uBaseColor, d.baseColor);
            gl.uniform3fv(this.uEmissive, d.emissive);
          }

          gl.bindVertexArray(d.vao);
          if (d.idxBuf) gl.drawElements(gl.TRIANGLES, d.idxCount, d.idxType, 0);
          else gl.drawArrays(gl.TRIANGLES, 0, d.idxCount);
          drawCalls++;
        }
        gl.disable(gl.POLYGON_OFFSET_FILL);

        // 150 `campus-props.js` Hardware-Instanced 3-Tier LOD Vehicles (450-face Sedan/SUV) & v3 Broadleaf/Conifer Trees
        if (entry.lodProps && !isolatedKey && this.propProg && this._propProtos && entry.normTransform) {
          const invS = 1.0 / Math.max(nt.s || 1, 1e-5);
          this._updateCampusPropsLod(entry.lodProps, [eyePos[0] * invS + nt.cx, eyePos[1] * invS + nt.cy, eyePos[2] * invS + nt.cz], this.hostState.renderTier);
          const doyNow = Number(this.hostState.runtimeCtx?.geoWeather?.dayOfYear) || 180;
          const bareVal = (doyNow < 80 || doyNow > 315) ? 0.78 : ((doyNow > 285) ? ((doyNow - 285) / 30) * 0.65 : 0.0);
          gl.useProgram(this.propProg);
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
          gl.disable(gl.CULL_FACE);
          gl.uniformMatrix4fv(this.uPropVp, false, vp);
          gl.uniformMatrix4fv(this.uPropNormMat, false, entry.normTransform.normMat);
          gl.uniformMatrix4fv(this.uPropLightVp, false, lightVp);
          gl.uniform1f(this.uPropTime, nowSec);
          gl.uniform1f(this.uPropWind, windAmt);
          gl.uniform3f(this.uPropEye, eyePos[0], eyePos[1], eyePos[2]);
          gl.uniform3f(this.uPropNormCenter, nt.cx, nt.cy, nt.cz);
          gl.uniform1f(this.uPropNormScale, nt.s);
          gl.uniform3fv(this.uPropHemiSky, hemiSky);
          gl.uniform3fv(this.uPropHemiGround, hemiGround);
          gl.uniform1f(this.uPropHemiInt, hemiIntensity);
          gl.uniform3fv(this.uPropSunDir, sunDir);
          gl.uniform3fv(this.uPropSunCol, sunColor);
          gl.uniform1f(this.uPropSunInt, sunIntensity);
          gl.uniform3fv(this.uPropMoonDir, moonDir);
          gl.uniform1f(this.uPropMoonInt, moonIntensity);
          gl.uniform1f(this.uPropPhysMode, isPhysAtm ? 1.0 : 0.0);
          gl.uniform1f(this.uPropExposure, exposure);
          gl.uniform1f(this.uPropSat, saturation);
          gl.uniform3fv(this.uPropFogCol, fogColor);
          gl.uniform1f(this.uPropFogDens, fogDensity);
          gl.uniform1f(this.uPropSnow, snowCover);
          gl.uniform1f(this.uPropBare, bareVal);
          gl.uniform1f(this.uPropCarLit, streetLights * 0.62);
          gl.uniform1f(this.uPropOuterDim, outerDim);
          gl.uniform3fv(this.uPropFoliage, foliageColor);
          gl.uniform3fv(this.uPropSkyRefl, skyRefl);
          gl.uniform1f(this.uPropShadowOn, shadowEnabled);
          if (shadowEnabled > 0.5 && this.shadowTex) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
            gl.uniform1i(this.uPropShadowMap, 1);
            gl.activeTexture(gl.TEXTURE0);
          }
          for (const grid of [this._propProtos.trees, this._propProtos.cars]) {
            for (let ty = 0; ty < 2; ty++) {
              for (let l = 0; l < 3; l++) {
                const pr = grid[ty][l];
                if (pr && pr.count > 0) {
                  gl.bindVertexArray(pr.vao);
                  gl.drawElementsInstanced(gl.TRIANGLES, pr.idxCount, gl.UNSIGNED_SHORT, 0, pr.count);
                  drawCalls++;
                }
              }
            }
          }
        }

        if (activeFloorSlice) {
          gl.useProgram(this.prog);
          this._drawFloorSliceVolume(vp, activeFloorSlice);
          drawCalls++;
        }

        // Multi-Tier Hardware-Instanced Quad Precipitation & 3D Storm Lightning (`drawArraysInstanced`)
        const pRain = atm.rain || 0.0, pSnow = atm.snow || 0.0, pDust = atm.dust || 0.0, pHaze = atm.haze || 0.0, pMist = atm.mist || 0.0;
        const pWindStreak = atm.windStreak || (atm.wind >= 0.58 ? (atm.wind - 0.45) * 1.45 : 0.0);
        const pAerosol = Math.max(pDust, pMist * 0.92, pHaze * 0.65);
        if (this.precipProg && this.precipVao && (pRain > 0.015 || pSnow > 0.015 || pAerosol > 0.03 || pWindStreak > 0.04)) {
          const ntP = entry.normTransform;
          const m2n = ntP?.s || 0.031;
          const surfaceNormY = (hasSurroundings && ntP) ? ((0.06 - ntP.cy) * ntP.s) : (groundY + 0.04);
          const clientW = Math.max(1, this.canvas.clientWidth || w);
          const curDpr = Math.max(1.0, Math.min(2.5, w / clientW));
          const projScale = h * 0.5 * Math.abs(proj[5] || 2.747);
          const amb0 = atm.ambient0 ?? 0.55;
          const flashBoost = (atm.flash || 0.0) * 0.85;
          const litFloor = Math.min(1.25, Math.max(0.84, amb0 * 0.82 + sunIntensity * 0.14 + 0.48) + flashBoost);
          const lx = this.hostState.cam.tx - eyePos[0], ly = this.hostState.cam.ty - eyePos[1], lz = this.hostState.cam.tz - eyePos[2];
          const lLen = Math.hypot(lx, ly, lz) || 1.0;
          const lookDir = [lx / lLen, ly / lLen, lz / lLen];

          // 150 `precip-cover.js` `nearBox(cam, fwd, ground)`: camera-following 42..75m box wrapping lens at ANY altitude
          const eyeHm = Math.max(0.0, (eyePos[1] - surfaceNormY) / m2n);
          const nearRm = Math.min(74.0, Math.max(42.0, 30.0 + 4.0 * eyeHm));
          const nearAboveM = Math.min(14.0, Math.max(6.0, 4.0 + 2.0 * eyeHm));
          const horizL = Math.hypot(lookDir[0], lookDir[2]);
          const aheadM = 0.40 * nearRm * Math.min(1.0, horizL);
          const nearCx = eyePos[0] + (horizL > 1e-4 ? (lookDir[0] / horizL) : 0.0) * aheadM * m2n;
          const nearCz = eyePos[2] + (horizL > 1e-4 ? (lookDir[2] / horizL) : 0.0) * aheadM * m2n;
          const nearY1 = Math.max(eyePos[1], surfaceNormY) + nearAboveM * m2n;
          const nearY0 = Math.max(surfaceNormY, nearY1 - 92.0 * m2n);

          const maxInst = this.precipMaxInstances || 40000;
          const pCov = entry.precipCover || null;
          const nearRainCnt = Math.min(maxInst, this.hostState.renderTier === "low" ? 4500 : (this.hostState.renderTier === "mid" ? 9000 : 14000));
          const farRainCnt = Math.min(maxInst, pCov ? pCov.rainFar : (this.hostState.renderTier === "low" ? 6500 : (this.hostState.renderTier === "mid" ? 18000 : 34000)));
          const splashCnt = Math.min(maxInst, this.hostState.renderTier === "low" ? 1200 : (this.hostState.renderTier === "mid" ? 2600 : 4500));
          const nearSnowCnt = Math.min(maxInst, this.hostState.renderTier === "low" ? 3200 : (this.hostState.renderTier === "mid" ? 6400 : 9200));
          const farSnowCnt = Math.min(maxInst, pCov ? pCov.snowFar : (this.hostState.renderTier === "low" ? 4200 : (this.hostState.renderTier === "mid" ? 10000 : 18000)));
          const farSpanM = Math.min(520.0, Math.max(220.0, pCov ? pCov.spanXZ : 380.0));

          gl.useProgram(this.precipProg);
          gl.bindVertexArray(this.precipVao);
          gl.disable(gl.CULL_FACE);
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.uniformMatrix4fv(this.uPrecipVp, false, vp);
          gl.uniform3f(this.uPrecipEye, eyePos[0], eyePos[1], eyePos[2]);
          gl.uniform3f(this.uPrecipCenter, this.hostState.cam.tx * 0.65, surfaceNormY, this.hostState.cam.tz * 0.65);
          gl.uniform3f(this.uPrecipLookDir, lookDir[0], lookDir[1], lookDir[2]);
          gl.uniform2f(this.uPrecipViewport, w, h);
          gl.uniform1f(this.uPrecipDpr, curDpr);
          gl.uniform1f(this.uPrecipProjScale, projScale);
          gl.uniform1f(this.uPrecipM2N, m2n);
          gl.uniform1f(this.uPrecipGroundY, surfaceNormY);
          gl.uniform1f(this.uPrecipTime, nowSec);
          gl.uniform2f(this.uPrecipWind, windVec[0], windVec[1]);
          gl.uniform2f(this.uPrecipBoxSpan, farSpanM, pCov ? pCov.top : 96.0);
          if (this.uPrecipNear) gl.uniform4f(this.uPrecipNear, nearCx, nearCz, nearRm * m2n, eyeHm);
          if (this.uPrecipNearY) gl.uniform2f(this.uPrecipNearY, nearY0, nearY1);

          if (pRain > 0.015) {
            const rainCol = [Math.min(1.0, 0.86 * litFloor), Math.min(1.0, 0.93 * litFloor), Math.min(1.0, 1.02 * litFloor)];
            gl.uniform1f(this.uPrecipMode, 1.0);
            gl.uniform3fv(this.uPrecipCol, rainCol);
            gl.uniform1f(this.uPrecipIntensity, pRain);
            gl.uniform1f(this.uPrecipPassTier, 0.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nearRainCnt);
            drawCalls++;
            gl.uniform1f(this.uPrecipPassTier, 1.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, farRainCnt);
            drawCalls++;

            gl.uniform1f(this.uPrecipMode, 4.0);
            gl.uniform1f(this.uPrecipPassTier, 0.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, splashCnt);
            drawCalls++;
          }

          if (pSnow > 0.015) {
            const snowScale = Math.min(1.10, Math.max(0.72, litFloor));
            const snowCol = [0.93 * snowScale, 0.96 * snowScale, Math.min(1.0, 1.0 * snowScale)];
            gl.uniform1f(this.uPrecipMode, 2.0);
            gl.uniform3fv(this.uPrecipCol, snowCol);
            gl.uniform1f(this.uPrecipIntensity, pSnow);
            gl.uniform1f(this.uPrecipPassTier, 0.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nearSnowCnt);
            drawCalls++;
            gl.uniform1f(this.uPrecipPassTier, 1.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, farSnowCnt);
            drawCalls++;
          }

          if (pAerosol > 0.03 && pRain <= 0.02 && pSnow <= 0.02) {
            const isDust = pDust >= 0.12;
            const aeroBase = isDust ? [0.88, 0.69, 0.44] : (pHaze >= 0.35 ? [0.78, 0.74, 0.64] : [0.90, 0.93, 0.97]);
            const aeroCol = aeroBase.map((c) => c * Math.min(1.0, Math.max(0.55, litFloor * 0.90)));
            const nearAeroCnt = Math.min(maxInst, isDust ? (this.hostState.renderTier === "low" ? 2600 : 6800) : (this.hostState.renderTier === "low" ? 500 : 1200));
            const farAeroCnt = Math.min(maxInst, isDust ? (this.hostState.renderTier === "low" ? 3200 : 9000) : (this.hostState.renderTier === "low" ? 700 : 1600));
            gl.uniform1f(this.uPrecipMode, isDust ? 3.0 : 3.4);
            gl.uniform3fv(this.uPrecipCol, aeroCol);
            gl.uniform1f(this.uPrecipIntensity, pAerosol);
            gl.uniform1f(this.uPrecipPassTier, 0.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nearAeroCnt);
            drawCalls++;
            gl.uniform1f(this.uPrecipPassTier, 1.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, farAeroCnt);
            drawCalls++;
          }

          if (pWindStreak > 0.04) {
            const windCol = [Math.min(1.0, 0.82 * litFloor), Math.min(1.0, 0.92 * litFloor), Math.min(1.0, 1.0 * litFloor)];
            const nearWindCnt = Math.min(maxInst, this.hostState.renderTier === "low" ? 900 : 2400);
            const farWindCnt = Math.min(maxInst, this.hostState.renderTier === "low" ? 1400 : 4200);
            gl.uniform1f(this.uPrecipMode, 5.0);
            gl.uniform3fv(this.uPrecipCol, windCol);
            gl.uniform1f(this.uPrecipIntensity, Math.min(1.0, pWindStreak));
            gl.uniform1f(this.uPrecipPassTier, 0.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nearWindCnt);
            drawCalls++;
            gl.uniform1f(this.uPrecipPassTier, 1.0);
            gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, farWindCnt);
            drawCalls++;
          }

          // 3D Forked Cloud-to-Ground Storm Lightning Bolt (visible even from bird's-eye oblique campus views)
          if (flashVal > 0.08 && hasSurroundings && this.shellProg) {
            if (!this._boltVao) {
              this._boltVao = gl.createVertexArray();
              this._boltBuf = gl.createBuffer();
              gl.bindVertexArray(this._boltVao);
              gl.bindBuffer(gl.ARRAY_BUFFER, this._boltBuf);
              gl.bufferData(gl.ARRAY_BUFFER, 256 * 3 * 4, gl.DYNAMIC_DRAW);
              gl.enableVertexAttribArray(0);
              gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
            }
            const bSeed = Number(atm.flashSeed || Math.floor(nowSec / 2.35));
            const sRand = (n) => { const x = Math.sin(bSeed * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
            const fhx = horizL > 1e-4 ? (lookDir[0] / horizL) : 0.0, fhz = horizL > 1e-4 ? (lookDir[2] / horizL) : -1.0;
            const rhx = -fhz, rhz = fhx;
            const latOff = (sRand(1) - 0.5) * 185.0 * m2n;
            const depOff = (135.0 + sRand(2) * 85.0) * m2n;
            const bx0 = this.hostState.cam.tx + fhx * depOff + rhx * latOff;
            const bz0 = this.hostState.cam.tz + fhz * depOff + rhz * latOff;
            const topY = surfaceNormY + 158.0 * m2n, botY = surfaceNormY + 4.0 * m2n;
            const bVerts = [];
            const pushBoltChain = (sx, sy, sz, ex, ey, ez, segs, jitM, idxBase) => {
              let px = sx, py = sy, pz = sz;
              for (let i = 1; i <= segs; i++) {
                const t = i / segs;
                const jw = i === segs ? 0.0 : Math.sin(t * Math.PI) * jitM * m2n;
                const nx = sx + (ex - sx) * t + (rhx * (sRand(idxBase + i * 2) - 0.5) + fhx * (sRand(idxBase + i * 2 + 1) - 0.5) * 0.4) * jw;
                const ny = sy + (ey - sy) * t;
                const nz = sz + (ez - sz) * t + (rhz * (sRand(idxBase + i * 2) - 0.5) + fhz * (sRand(idxBase + i * 2 + 1) - 0.5) * 0.4) * jw;
                bVerts.push(px, py, pz, nx, ny, nz);
                if (idxBase === 10 && (i === 5 || i === 9 || i === 13)) {
                  const sideSgn = (i === 9 ? -1 : 1) * (sRand(idxBase + i * 7) > 0.5 ? 1 : -1);
                  const brX = nx + rhx * sideSgn * (22.0 + sRand(i * 11) * 18.0) * m2n;
                  const brZ = nz + rhz * sideSgn * (22.0 + sRand(i * 11) * 18.0) * m2n;
                  const brY = Math.max(botY, ny - (32.0 + sRand(i * 13) * 24.0) * m2n);
                  let qx = nx, qy = ny, qz = nz;
                  for (let k = 1; k <= 5; k++) {
                    const kt = k / 5;
                    const kx = nx + (brX - nx) * kt + rhx * (sRand(80 + i * 9 + k) - 0.5) * 6.5 * m2n;
                    const ky = ny + (brY - ny) * kt;
                    const kz = nz + (brZ - nz) * kt + rhz * (sRand(95 + i * 9 + k) - 0.5) * 6.5 * m2n;
                    bVerts.push(qx, qy, qz, kx, ky, kz);
                    qx = kx; qy = ky; qz = kz;
                  }
                }
                px = nx; py = ny; pz = nz;
              }
            };
            pushBoltChain(bx0, topY, bz0, bx0 + rhx * (sRand(3) - 0.5) * 18.0 * m2n, botY, bz0 + rhz * (sRand(3) - 0.5) * 18.0 * m2n, 18, 16.0, 10);
            const fArr = new Float32Array(bVerts);
            gl.useProgram(this.shellProg);
            gl.bindVertexArray(this._boltVao);
            gl.bindBuffer(gl.ARRAY_BUFFER, this._boltBuf);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, fArr);
            gl.blendFunc(gl.ONE, gl.ONE);
            const bInt = Math.min(1.0, flashVal);
            gl.uniformMatrix4fv(this.uShellMvp, false, vp);
            gl.uniform4f(this.uShellCol, 0.92 * bInt, 0.96 * bInt, 1.0 * bInt, 1.0);
            gl.drawArrays(gl.LINES, 0, fArr.length / 3);
            const offShift = this._mat4Identity();
            offShift[12] = rhx * 0.9 * m2n; offShift[14] = rhz * 0.9 * m2n;
            gl.uniformMatrix4fv(this.uShellMvp, false, mat4Mul(vp, offShift));
            gl.uniform4f(this.uShellCol, 0.45 * bInt, 0.68 * bInt, 1.0 * bInt, 0.85);
            gl.drawArrays(gl.LINES, 0, fArr.length / 3);
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            drawCalls += 2;
          }

          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        // 150 `campus-glow.js` Complete Single-Building Outliner: 0.8m BackSide Shell Halo + `#22d3ee` Structural Wireframe
        if (!(this.loaderOverlayState && this.loaderOverlayState.active) && hasSurroundings && entry.normTransform && glowLvl !== "off") {
          const selKey = this.hostState.floorPanelState?.nodeName || this.hostState._selectedNodeKey || null;
          const gPresets = { weak: { edge: 0.35, shell: 0.30 }, mid: { edge: 0.55, shell: 0.48 }, strong: { edge: 0.80, shell: 0.68 } };
          const gSpec = gPresets[glowLvl] || gPresets.mid;
          if (hoveredNodeName || selKey) {
            if (this.shellProg) {
              const targets = [];
              if (selKey) targets.push([selKey, 1.0]);
              if (hoveredNodeName && hoveredNodeName !== selKey) targets.push([hoveredNodeName, 0.60]);
              gl.useProgram(this.shellProg);
              gl.enable(gl.DEPTH_TEST);
              gl.depthMask(false);
              gl.enable(gl.BLEND);
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
              gl.enable(gl.CULL_FACE);
              gl.cullFace(gl.FRONT);
              for (const [bKey, strength] of targets) {
                const bObj = entry.buildings.find((b) => b.isCampusBldg && (b.nodeName === bKey || b.buildingId === bKey));
                if (!bObj || !Array.isArray(bObj.rawMin) || !Number.isFinite(bObj.rawMin[0])) continue;
                const szX = Math.max(8.0, bObj.rawMax[0] - bObj.rawMin[0]);
                const szY = Math.max(6.0, bObj.rawMax[1] - bObj.rawMin[1]);
                const szZ = Math.max(8.0, bObj.rawMax[2] - bObj.rawMin[2]);
                const cxB = (bObj.rawMin[0] + bObj.rawMax[0]) * 0.5;
                const czB = (bObj.rawMin[2] + bObj.rawMax[2]) * 0.5;
                const y0B = bObj.rawMin[1];
                const kXZ = 1.0 + 1.6 / Math.min(szX, szZ);
                const kY = 1.0 + 0.8 / szY;
                const expandMat = new Float32Array([
                  kXZ, 0, 0, 0,
                  0, kY, 0, 0,
                  0, 0, kXZ, 0,
                  cxB * (1.0 - kXZ), y0B * (1.0 - kY), czB * (1.0 - kXZ), 1,
                ]);
                const vpNormExp = mat4Mul(vp, mat4Mul(entry.normTransform.normMat, expandMat));
                let wallDraws = entry.draws.filter((d) => !d.hiddenByEnv && (d.nodeName === bObj.nodeName || d.buildingId === bObj.buildingId) && d.matName === "wall");
                if (!wallDraws.length) {
                  wallDraws = entry.draws.filter((d) => !d.hiddenByEnv && d.nodeName === bObj.nodeName && !/^(glass|glass-lit|roof|mat_roof)$/i.test(d.matName || ""));
                }
                gl.uniform4f(this.uShellCol, 0.133, 0.827, 0.933, gSpec.shell * strength);
                for (const wd of wallDraws) {
                  gl.uniformMatrix4fv(this.uShellMvp, false, mat4Mul(vpNormExp, wd.world));
                  gl.bindVertexArray(wd.vao);
                  if (wd.idxBuf) gl.drawElements(gl.TRIANGLES, wd.idxCount, wd.idxType, 0);
                  else gl.drawArrays(gl.TRIANGLES, 0, wd.idxCount);
                  drawCalls++;
                }
              }
              gl.disable(gl.CULL_FACE);
            }
            if (this.lineArtProg && this.activeLineArt) {
              const la = this.activeLineArt;
              const useDirect = Boolean(la.sourceKey && String(la.sourceKey).endsWith(".json"));
              const baseShift = this._mat4Identity();
              baseShift[13] = entry.normTransform.minY || 0.0;
              const lineMvp = mat4Mul(vp, useDirect ? entry.normTransform.normMat : mat4Mul(entry.normTransform.normMat, baseShift));
              gl.useProgram(this.lineArtProg);
              gl.enable(gl.DEPTH_TEST);
              gl.depthMask(false);
              gl.enable(gl.BLEND);
              gl.blendFunc(gl.ONE, gl.ONE);
              gl.uniformMatrix4fv(this.uLineMvp, false, lineMvp);
              gl.uniform2f(this.uLineCenter, la.center[0], la.center[1]);
              gl.uniform1f(this.uLineGrid, 0.0);
              gl.uniform1f(this.uLinePlan, 0.0);
              gl.uniform1f(this.uLineRise, 1.0);
              gl.uniform1f(this.uLineRiseDur, la.riseDur || 0.175);
              gl.uniform1f(this.uLineKey, 0.85);
              gl.uniform1f(this.uLineTime, nowSec);
              gl.uniform1f(this.uLineOnlyKey, 0.0);
              gl.bindVertexArray(la.vao);
              for (const r of la.bldgRanges || []) {
                const isSel = selKey && (r.name === selKey || r.id === selKey);
                const isHov = hoveredNodeName && (r.name === hoveredNodeName || r.id === hoveredNodeName);
                if (!isSel && !isHov) continue;
                gl.uniform1f(this.uLineFade, gSpec.edge * (isSel ? 1.0 : 0.60));
                gl.drawArrays(gl.LINES, r.v0, r.v1 - r.v0);
                drawCalls++;
              }
              gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            }
            gl.disable(gl.BLEND);
            gl.depthMask(true);
          }
        } else if (!(this.loaderOverlayState && this.loaderOverlayState.active) && !hasSurroundings && this.shellProg && this.selEdgeVao && this.selBoxFillVao && this.selRingVao) {
          // 150 `interaction.js` Underground Plant Equipment 3-Part Highlight (`selBox` + `BackSide selFill` + `easeOutBack` Ground Pulse Ring)
          const selKey = this.hostState._selectedNodeKey || null;
          const isLightCv = envThemeKey === "industrial-light";
          const mkBoxMvp = (bMin, bMax, pad) => {
            const cxB = (bMin[0] + bMax[0]) * 0.5, cyB = (bMin[1] + bMax[1]) * 0.5, czB = (bMin[2] + bMax[2]) * 0.5;
            const sxB = Math.max(0.06, (bMax[0] - bMin[0]) * pad);
            const syB = Math.max(0.06, (bMax[1] - bMin[1]) * pad);
            const szB = Math.max(0.06, (bMax[2] - bMin[2]) * pad);
            return mat4Mul(vp, new Float32Array([
              sxB, 0, 0, 0,
              0, syB, 0, 0,
              0, 0, szB, 0,
              cxB, cyB, czB, 1,
            ]));
          };
          gl.useProgram(this.shellProg);
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

          if (hoveredNodeName && hoveredNodeName !== selKey) {
            const hObj = entry.buildings.find((b) => b.nodeName === hoveredNodeName);
            if (hObj && Array.isArray(hObj.min) && Number.isFinite(hObj.min[0])) {
              const hMvp = mkBoxMvp(hObj.min, hObj.max, 1.035);
              const hc = isLightCv ? [0.16, 0.48, 0.68] : [0.48, 0.78, 0.92];
              gl.uniformMatrix4fv(this.uShellMvp, false, hMvp);
              gl.bindVertexArray(this.selEdgeVao);
              gl.depthFunc(gl.LEQUAL);
              gl.uniform4f(this.uShellCol, hc[0], hc[1], hc[2], 0.40);
              gl.drawArrays(gl.LINES, 0, 24);
              gl.depthFunc(gl.GREATER);
              gl.uniform4f(this.uShellCol, hc[0], hc[1], hc[2], 0.09);
              gl.drawArrays(gl.LINES, 0, 24);
              gl.depthFunc(gl.LEQUAL);
              drawCalls += 2;
            }
          }

          if (selKey) {
            const sObj = entry.buildings.find((b) => b.nodeName === selKey);
            if (sObj && Array.isArray(sObj.min) && Number.isFinite(sObj.min[0])) {
              const effSel = typeof resolveEffectiveBuildingMeta === "function" ? this.hostState.resolveEffectiveBuildingMeta(sObj) : sObj;
              const sSt = effSel?.deviceId
                ? this.hostState.resolveDeviceVisualState(effSel.deviceId, this.hostState.telemetry[effSel.deviceId])
                : (effSel?.hmiRole === "heat_pump_units" ? resolveChillerUnitState(effSel.hmiIndex || 0) : null);
              const sc = sSt?.isFault
                ? deviceStatusLed(sSt.statusKey === "alarm" ? "alarm" : "fault", 1).base.slice(0, 3)
                : (isLightCv ? [0.12, 0.48, 0.67] : [0.24, 0.72, 0.85]);
              const pulse = 0.68 + 0.22 * Math.sin(nowSec * 2.6);
              const sMvp = mkBoxMvp(sObj.min, sObj.max, 1.055);

              // 1) BackSide translucent volume veil (`selFill`)
              gl.enable(gl.CULL_FACE);
              gl.cullFace(gl.FRONT);
              gl.depthFunc(gl.LEQUAL);
              gl.uniformMatrix4fv(this.uShellMvp, false, sMvp);
              gl.uniform4f(this.uShellCol, sc[0], sc[1], sc[2], 0.024 + 0.020 * pulse);
              gl.bindVertexArray(this.selBoxFillVao);
              gl.drawArrays(gl.TRIANGLES, 0, 36);
              gl.disable(gl.CULL_FACE);
              drawCalls++;

              // 2) Crisp breathing 3D edge wireframe (`selBox`, depth-aware front + subtle occluded pass)
              gl.bindVertexArray(this.selEdgeVao);
              gl.depthFunc(gl.LEQUAL);
              gl.uniform4f(this.uShellCol, sc[0], sc[1], sc[2], 0.66 * pulse);
              gl.drawArrays(gl.LINES, 0, 24);
              gl.depthFunc(gl.GREATER);
              gl.uniform4f(this.uShellCol, sc[0], sc[1], sc[2], 0.15 * pulse);
              gl.drawArrays(gl.LINES, 0, 24);
              gl.depthFunc(gl.LEQUAL);
              drawCalls += 2;

              // 3) Ground-plane `easeOutBack` expanding pulse ring (`ring`, period = 1.9s)
              const k = (nowSec % 1.9) / 1.9;
              const c1 = 1.70158, c3 = c1 + 1.0;
              const easeBack = 1.0 + c3 * Math.pow(k - 1.0, 3) + c1 * Math.pow(k - 1.0, 2);
              const spanXZ = Math.max(sObj.max[0] - sObj.min[0], sObj.max[2] - sObj.min[2]);
              const baseR = spanXZ * 0.72 + 0.09 * (nt.s || 1.0) * 6.0;
              const ringR = Math.max(0.12, baseR * (0.90 + easeBack * 0.36));
              const ringY = Math.max(groundY + 0.004, sObj.min[1] + 0.006);
              const rMvp = mat4Mul(vp, new Float32Array([
                ringR, 0, 0, 0,
                0, 1, 0, 0,
                0, 0, ringR, 0,
                (sObj.min[0] + sObj.max[0]) * 0.5, ringY, (sObj.min[2] + sObj.max[2]) * 0.5, 1,
              ]));
              const ringAlpha = (0.42 * (1.0 - k) * (1.0 - k) + 0.04) * (isLightCv ? 0.85 : 1.0);
              gl.uniformMatrix4fv(this.uShellMvp, false, rMvp);
              gl.uniform4f(this.uShellCol, sc[0], sc[1], sc[2], ringAlpha);
              gl.bindVertexArray(this.selRingVao);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, this.selRingVerts || 146);
              drawCalls++;
            }
          }
          gl.depthFunc(gl.LEQUAL);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
        if (this.loaderOverlayState && this.loaderOverlayState.active) {
          drawCalls += this._renderLoaderVeilAndLines(vp, nowSec);
        }
        if (useBloomPass) {
          this._runBloomPostPass(w, h, baseTheme.flatBg && envThemeKey === "industrial-light" ? 0.06 : (hasSurroundings ? 0.14 : 0.09), hasSurroundings ? 0.90 : 0.96, flashVal);
          drawCalls += 4;
        }
        this.lastDrawCalls = drawCalls;
        gl.bindVertexArray(null);
      }
    }



export function mat4Invert(m) {
  const inv = new Float32Array(16);
  inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
  inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
  inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
  inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
  inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
  inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
  inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
  inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
  inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
  inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
  inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
  inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
  inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
  inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
  inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
  inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
  let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
  if (Math.abs(det) < 1e-8) return null;
  det = 1.0 / det;
  for (let i = 0; i < 16; i++) inv[i] *= det;
  return inv;
}

export function screenToWorldRay(mx, my, w, h, invVP, eye) {
  if (!invVP) return null;
  const nx = (mx / w) * 2 - 1, ny = 1 - (my / h) * 2;
  const x = invVP[0]*nx + invVP[4]*ny + invVP[8] + invVP[12];
  const y = invVP[1]*nx + invVP[5]*ny + invVP[9] + invVP[13];
  const z = invVP[2]*nx + invVP[6]*ny + invVP[10] + invVP[14];
  const cw = invVP[3]*nx + invVP[7]*ny + invVP[11] + invVP[15] || 1;
  let dx = x / cw - eye[0], dy = y / cw - eye[1], dz = z / cw - eye[2];
  const len = Math.hypot(dx, dy, dz) || 1;
  return { o: eye, d: [dx / len, dy / len, dz / len] };
}

export function rayIntersectsAABB(o, d, bMin, bMax) {
  let tmin = -Infinity, tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-6) {
      if (o[i] < bMin[i] || o[i] > bMax[i]) return null;
    } else {
      let t1 = (bMin[i] - o[i]) / d[i], t2 = (bMax[i] - o[i]) / d[i];
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmax >= 0 ? Math.max(0, tmin) : null;
}

export { mat4Perspective, mat4LookAt, mat4Mul, projectPoint, CANVAS_ENV_THEMES, WebGLGlbRenderer };
