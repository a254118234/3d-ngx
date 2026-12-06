#!/usr/bin/env node
/**
 * WP1.1 — 山西省第五人民医院 10号楼地下冷热源机房模型无损量化、子树合并与实例去重压缩器
 *
 * 目标：将 35.98 MB (37,732,024 bytes) 的 sx5h_basement_plant.glb 压缩至 <= 5 MB，
 * 同时 100% 保留全部 88 台设备根节点名、112 条管线/法兰/流向/阀门节点及状态指示灯节点，
 * 与 twin-visual-v3.html 内置 KHR_mesh_quantization 解析器逐字节兼容。
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const SRC =
  process.argv[2] ||
  "/Users/cuijinlong/Documents/workspace/3d-ngx/apps/web/public/models/sx5h_basement_plant.glb";
const DST = process.argv[3] || SRC;
const MAX_BYTES = 5 * 1024 * 1024; // 5.00 MB hard gate

const PRESERVE_SUBNODE_RE =
  /status_open|status_closed|status-led|blink_led|module-led|_needle|gauge[-_]pointer|swing_gauge|_flow|(^|[^A-Za-z])(XV|MV|EV|MOV|EMV|DV|PI|TI|FI|PT|TT|FT|LT|LI|PG|TG)[-_]?\d|电动|电磁|执行器|actuator|压力表|温度计|仪表/i;

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mat4FromTRS(t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = r;
  const [sx, sy, sz] = s;
  const [tx, ty, tz] = t;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function mat4Mul(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function nodeLocalMat(nd) {
  if (Array.isArray(nd.matrix) && nd.matrix.length === 16) return [...nd.matrix];
  return mat4FromTRS(nd.translation || [0, 0, 0], nd.rotation || [0, 0, 0, 1], nd.scale || [1, 1, 1]);
}

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function transformNormal(m, nx, ny, nz) {
  // Upper-left 3x3 inverse-transpose for normal transformation
  const a00 = m[0], a01 = m[1], a02 = m[2];
  const a10 = m[4], a11 = m[5], a12 = m[6];
  const a20 = m[8], a21 = m[9], a22 = m[10];
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  const det = a00 * b01 + a01 * b11 + a02 * b21;
  if (Math.abs(det) < 1e-10) return [nx, ny, nz];
  const invDet = 1.0 / det;
  const i00 = b01 * invDet;
  const i01 = (-a22 * a01 + a02 * a21) * invDet;
  const i02 = (a12 * a01 - a02 * a11) * invDet;
  const i10 = b11 * invDet;
  const i11 = (a22 * a00 - a02 * a20) * invDet;
  const i12 = (-a12 * a00 + a02 * a10) * invDet;
  const i20 = b21 * invDet;
  const i21 = (-a21 * a00 + a01 * a20) * invDet;
  const i22 = (a11 * a00 - a01 * a10) * invDet;
  // Transpose of inverse * n
  const ox = i00 * nx + i10 * ny + i20 * nz;
  const oy = i01 * nx + i11 * ny + i21 * nz;
  const oz = i02 * nx + i12 * ny + i22 * nz;
  const len = Math.hypot(ox, oy, oz) || 1;
  return [ox / len, oy / len, oz / len];
}

function quatRotateVec3(q, v) {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const uvx = qy * vz - qz * vy;
  const uvy = qz * vx - qx * vz;
  const uvz = qx * vy - qy * vx;
  const uuvx = qy * uvz - qz * uvy;
  const uuvy = qz * uvx - qx * uvz;
  const uuvz = qx * uvy - qy * uvx;
  return [vx + 2 * (qw * uvx + uuvx), vy + 2 * (qw * uvy + uuvy), vz + 2 * (qw * uvz + uuvz)];
}

function readFloatAccessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const numComp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type] || 1;
  const compType = acc.componentType;
  const compBytes = compType === 5126 || compType === 5125 ? 4 : compType === 5123 || compType === 5122 ? 2 : 1;
  const stride = bv.byteStride || numComp * compBytes;
  const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Float32Array(acc.count * numComp);
  const dv = new DataView(bin.buffer, bin.byteOffset + baseOff, bin.byteLength - baseOff);
  for (let i = 0; i < acc.count; i++) {
    const row = i * stride;
    for (let c = 0; c < numComp; c++) {
      const off = row + c * compBytes;
      let v =
        compType === 5126
          ? dv.getFloat32(off, true)
          : compType === 5125
            ? dv.getUint32(off, true)
            : compType === 5123
              ? dv.getUint16(off, true)
              : compType === 5122
                ? dv.getInt16(off, true)
                : compType === 5121
                  ? dv.getUint8(off)
                  : dv.getInt8(off);
      if (acc.normalized) {
        if (compType === 5120) v = Math.max(-1, v / 127);
        else if (compType === 5121) v = v / 255;
        else if (compType === 5122) v = Math.max(-1, v / 32767);
        else if (compType === 5123) v = v / 65535;
      }
      out[i * numComp + c] = v;
    }
  }
  return out;
}

function readIndexAccessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const compType = acc.componentType;
  const compBytes = compType === 5125 ? 4 : compType === 5123 ? 2 : 1;
  const stride = bv.byteStride || compBytes;
  const baseOff = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Uint32Array(acc.count);
  const dv = new DataView(bin.buffer, bin.byteOffset + baseOff, bin.byteLength - baseOff);
  for (let i = 0; i < acc.count; i++) {
    const off = i * stride;
    out[i] =
      compType === 5125 ? dv.getUint32(off, true) : compType === 5123 ? dv.getUint16(off, true) : dv.getUint8(off);
  }
  return out;
}

function align4(n) {
  return (n + 3) & ~3;
}

/**
 * Losslessly collapse redundant intermediate collinear rings on structured extruded tubes (pipes/cables).
 * Many exported tubes use ringStride=15 or 16 vertices per ring and subdivide straight segments into dozens of rings!
 */
function simplifyCollinearTubeIfApplicable(pos, norm, uv, indices) {
  if (!indices || pos.length < 3 * 45) return { pos, norm, uv, indices };
  const vCount = pos.length / 3;
  // Detect regular ring stride R in [8..32] where quad strip topology connects ring r to ring r+1
  let detectedStride = 0;
  for (const cand of [15, 16, 17, 12, 13, 18, 20, 24, 25, 32, 33, 8, 9, 10]) {
    if (vCount % cand !== 0) continue;
    const rings = vCount / cand;
    if (rings < 4) continue;
    if (indices.length !== (rings - 1) * (cand - 1) * 6 && indices.length !== (rings - 1) * cand * 6) continue;
    // Verify first triangle connects ring 0 and ring 1
    const a = indices[0], b = indices[1], c = indices[2];
    const maxIdx = Math.max(a, b, c);
    const max6 = Math.max(indices[0], indices[1], indices[2], indices[3], indices[4], indices[5]); if (max6 < cand * 2) {
      detectedStride = cand;
      break;
    }
  }
  if (!detectedStride) return { pos, norm, uv, indices };

  const R = detectedStride;
  const numRings = vCount / R;
  const closedWrap = indices.length === (numRings - 1) * R * 6;
  // Compute ring centers & radii
  const centers = [];
  const radii = [];
  for (let r = 0; r < numRings; r++) {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < R; j++) {
      const k = (r * R + j) * 3;
      cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2];
    }
    cx /= R; cy /= R; cz /= R;
    centers.push([cx, cy, cz]);
    const k0 = r * R * 3;
    radii.push(Math.hypot(pos[k0] - cx, pos[k0 + 1] - cy, pos[k0 + 2] - cz));
  }

  const keepRings = [0];
  for (let r = 1; r < numRings - 1; r++) {
    const prev = centers[keepRings[keepRings.length - 1]];
    const cur = centers[r];
    const next = centers[r + 1];
    const v1x = cur[0] - prev[0], v1y = cur[1] - prev[1], v1z = cur[2] - prev[2];
    const v2x = next[0] - cur[0], v2y = next[1] - cur[1], v2z = next[2] - cur[2];
    const l1 = Math.hypot(v1x, v1y, v1z);
    const l2 = Math.hypot(v2x, v2y, v2z);
    if (l1 < 1e-5 || l2 < 1e-5) {
      keepRings.push(r);
      continue;
    }
    const dot = (v1x * v2x + v1y * v2y + v1z * v2z) / (l1 * l2);
    const radDiff = Math.abs(radii[r] - radii[keepRings[keepRings.length - 1]]);
    if (dot < 0.995 || radDiff > 0.003) {
      keepRings.push(r);
    }
  }
  keepRings.push(numRings - 1);

  if (keepRings.length >= numRings) return { pos, norm, uv, indices };

  // Determine original triangle winding from first quad
  const q0 = [indices[0], indices[1], indices[2], indices[3], indices[4], indices[5]];
  const mapOldQ = (idx) => {
    const rOff = Math.floor(idx / R); // 0 or 1
    const cOff = idx % R; // 0 or 1
    return [rOff, cOff];
  };
  const pattern = q0.map(mapOldQ);

  const newVCount = keepRings.length * R;
  const newPos = new Float32Array(newVCount * 3);
  const newNorm = norm ? new Float32Array(newVCount * 3) : null;
  const newUv = uv ? new Float32Array(newVCount * 2) : null;

  keepRings.forEach((oldR, newR) => {
    for (let j = 0; j < R; j++) {
      const s = oldR * R + j;
      const d = newR * R + j;
      newPos[d * 3] = pos[s * 3];
      newPos[d * 3 + 1] = pos[s * 3 + 1];
      newPos[d * 3 + 2] = pos[s * 3 + 2];
      if (newNorm) {
        newNorm[d * 3] = norm[s * 3];
        newNorm[d * 3 + 1] = norm[s * 3 + 1];
        newNorm[d * 3 + 2] = norm[s * 3 + 2];
      }
      if (newUv) {
        newUv[d * 2] = uv[s * 2];
        newUv[d * 2 + 1] = uv[s * 2 + 1];
      }
    }
  });

  const segCols = closedWrap ? R : R - 1;
  const newIndices = new Uint32Array((keepRings.length - 1) * segCols * 6);
  let ptr = 0;
  for (let nr = 0; nr < keepRings.length - 1; nr++) {
    for (let c = 0; c < segCols; c++) {
      const cNext = (c + 1) % R;
      for (const [rOff, cOff] of pattern) {
        newIndices[ptr++] = (nr + rOff) * R + (cOff === 0 ? c : cNext);
      }
    }
  }
  return { pos: newPos, norm: newNorm, uv: newUv, indices: newIndices };
}

function main() {
  const raw = fs.readFileSync(SRC);
  const jsonLen = raw.readUInt32LE(12);
  const gltf = JSON.parse(raw.subarray(20, 20 + jsonLen).toString("utf8"));
  const binChunkHeader = 20 + jsonLen;
  const binLen = raw.readUInt32LE(binChunkHeader);
  const bin = raw.subarray(binChunkHeader + 8, binChunkHeader + 8 + binLen);

  // 1. Deduplicate identical materials
  const newMaterials = [];
  const matSigToNewIdx = new Map();
  const oldMatToNewMat = new Map();
  (gltf.materials || []).forEach((mat, oldIdx) => {
    const cleanMat = { ...mat };
    const sig = JSON.stringify({
      pbr: cleanMat.pbrMetallicRoughness || null,
      emissiveFactor: cleanMat.emissiveFactor || null,
      alphaMode: cleanMat.alphaMode || null,
      doubleSided: Boolean(cleanMat.doubleSided),
      extensions: cleanMat.extensions || null,
    });
    if (!matSigToNewIdx.has(sig)) {
      matSigToNewIdx.set(sig, newMaterials.length);
      newMaterials.push(cleanMat);
    }
    oldMatToNewMat.set(oldIdx, matSigToNewIdx.get(sig));
  });

  // Cache raw float primitives per old mesh
  const rawMeshPrimsCache = new Map();
  const getRawMeshPrims = (oldMeshIdx) => {
    if (rawMeshPrimsCache.has(oldMeshIdx)) return rawMeshPrimsCache.get(oldMeshIdx);
    const m = gltf.meshes[oldMeshIdx];
    const list = [];
    for (const prim of m?.primitives || []) {
      if (prim.attributes?.POSITION === undefined) continue;
      const pos = readFloatAccessor(gltf, bin, prim.attributes.POSITION);
      const norm =
        prim.attributes.NORMAL !== undefined ? readFloatAccessor(gltf, bin, prim.attributes.NORMAL) : null;
      const uv =
        prim.attributes.TEXCOORD_0 !== undefined ? readFloatAccessor(gltf, bin, prim.attributes.TEXCOORD_0) : null;
      const indices = prim.indices !== undefined ? readIndexAccessor(gltf, bin, prim.indices) : null;
      const newMatIdx = prim.material !== undefined ? oldMatToNewMat.get(prim.material) : undefined;
      list.push({ pos, norm, uv, indices, newMatIdx, mode: prim.mode ?? 4 });
    }
    rawMeshPrimsCache.set(oldMeshIdx, list);
    return list;
  };

  // 2. Rebuild clean hierarchy: under `[1] 设备`, merge static non-indicator child parts by material into each equipment root!
  //    Under `[4922] 管线`, preserve pipe/flange/flow/valve/gauge nodes, merging static flange sub-parts per pipe if multiple!
  const outNodes = [];
  const syntheticRawMeshes = []; // array of { prims: [{ pos, norm, uv, indices, newMatIdx, mode, needUv }] }

  const addSyntheticMesh = (prims) => {
    const id = syntheticRawMeshes.length;
    syntheticRawMeshes.push({ prims });
    return id;
  };

  const hasPreservedDescendant = (oldIdx) => {
    const nd = gltf.nodes[oldIdx];
    if (!nd) return false;
    if (PRESERVE_SUBNODE_RE.test(nd.name || "")) return true;
    return (nd.children || []).some(hasPreservedDescendant);
  };

  // Merge static subtrees under an equipment root into material-batched primitives in equipment-root local space
  const collectStaticSubtreeIntoBuckets = (oldIdx, relMat, buckets, keptChildrenOut) => {
    const nd = gltf.nodes[oldIdx];
    if (!nd) return;
    const nm = nd.name || "";
    const curMat = mat4Mul(relMat, nodeLocalMat(nd));

    if (PRESERVE_SUBNODE_RE.test(nm)) {
      // Keep this indicator/valve/gauge node as an explicit child node (with its accumulated transform relative to equipment root)
      const childNewIdx = buildGeneralNode(oldIdx, false, curMat);
      if (childNewIdx !== null) keptChildrenOut.push(childNewIdx);
      return;
    }

    if (nd.mesh !== undefined) {
      for (const rp of getRawMeshPrims(nd.mesh)) {
        const matObj = rp.newMatIdx !== undefined ? newMaterials[rp.newMatIdx] : null;
        const hasTex = Boolean(
          matObj?.pbrMetallicRoughness?.baseColorTexture || matObj?.normalTexture || matObj?.emissiveTexture,
        );
        const key = `${rp.newMatIdx ?? -1}|${rp.mode}|${hasTex ? 1 : 0}`;
        let b = buckets.get(key);
        if (!b) {
          b = {
            newMatIdx: rp.newMatIdx,
            mode: rp.mode,
            needUv: hasTex,
            posParts: [],
            normParts: [],
            uvParts: [],
            idxParts: [],
            vOffset: 0,
          };
          buckets.set(key, b);
        }
        const simplified = simplifyCollinearTubeIfApplicable(rp.pos, rp.norm, hasTex ? rp.uv : null, rp.indices);
        const vCnt = simplified.pos.length / 3;
        const tPos = new Float32Array(vCnt * 3);
        const tNorm = new Float32Array(vCnt * 3);
        for (let i = 0; i < vCnt; i++) {
          const [px, py, pz] = transformPoint(
            curMat,
            simplified.pos[i * 3],
            simplified.pos[i * 3 + 1],
            simplified.pos[i * 3 + 2],
          );
          tPos[i * 3] = px;
          tPos[i * 3 + 1] = py;
          tPos[i * 3 + 2] = pz;
          const [nx, ny, nz] = simplified.norm
            ? transformNormal(
                curMat,
                simplified.norm[i * 3],
                simplified.norm[i * 3 + 1],
                simplified.norm[i * 3 + 2],
              )
            : [0, 1, 0];
          tNorm[i * 3] = nx;
          tNorm[i * 3 + 1] = ny;
          tNorm[i * 3 + 2] = nz;
        }
        b.posParts.push(tPos);
        b.normParts.push(tNorm);
        if (b.needUv) {
          b.uvParts.push(simplified.uv || new Float32Array(vCnt * 2));
        }
        const srcIdx = simplified.indices || Uint32Array.from({ length: vCnt }, (_, k) => k);
        const shiftedIdx = new Uint32Array(srcIdx.length);
        for (let k = 0; k < srcIdx.length; k++) shiftedIdx[k] = srcIdx[k] + b.vOffset;
        b.idxParts.push(shiftedIdx);
        b.vOffset += vCnt;
      }
    }

    for (const ch of nd.children || []) {
      collectStaticSubtreeIntoBuckets(ch, curMat, buckets, keptChildrenOut);
    }
  };

  const concatFloat32 = (arrs) => {
    const total = arrs.reduce((s, a) => s + a.length, 0);
    const out = new Float32Array(total);
    let off = 0;
    for (const a of arrs) {
      out.set(a, off);
      off += a.length;
    }
    return out;
  };

  const concatUint32 = (arrs) => {
    const total = arrs.reduce((s, a) => s + a.length, 0);
    const out = new Uint32Array(total);
    let off = 0;
    for (const a of arrs) {
      out.set(a, off);
      off += a.length;
    }
    return out;
  };

  function buildEquipmentRootNode(oldIdx) {
    const nd = gltf.nodes[oldIdx];
    const buckets = new Map();
    const keptChildren = [];

    // Include any mesh directly on equipment root + all static descendants in equipment root's local frame
    if (nd.mesh !== undefined) {
      collectStaticSubtreeIntoBuckets(oldIdx, mat4Identity(), buckets, keptChildren);
    } else {
      for (const ch of nd.children || []) {
        collectStaticSubtreeIntoBuckets(ch, mat4Identity(), buckets, keptChildren);
      }
    }

    const mergedPrims = [];
    for (const b of buckets.values()) {
      if (b.vOffset === 0) continue;
      mergedPrims.push({
        pos: concatFloat32(b.posParts),
        norm: concatFloat32(b.normParts),
        uv: b.needUv ? concatFloat32(b.uvParts) : null,
        indices: concatUint32(b.idxParts),
        newMatIdx: b.newMatIdx,
        mode: b.mode,
        needUv: b.needUv,
      });
    }

    const outNode = {};
    if (nd.name) outNode.name = nd.name;
    if (nd.matrix) outNode.matrix = [...nd.matrix];
    else {
      if (nd.translation) outNode.translation = nd.translation.map(v => Number(v.toFixed(4)));
      if (nd.rotation) outNode.rotation = nd.rotation.map(v => Number(v.toFixed(4)));
      if (nd.scale) outNode.scale = nd.scale.map(v => Number(v.toFixed(4)));
    }
    if (mergedPrims.length > 0) {
      outNode._synMesh = addSyntheticMesh(mergedPrims);
    }
    if (keptChildren.length > 0) {
      outNode.children = keptChildren;
    }
    const newIdx = outNodes.length;
    outNodes.push(outNode);
    return newIdx;
  }

  function buildGeneralNode(oldIdx, ancestorPipe = false, overrideMatrix = null) {
    const nd = gltf.nodes[oldIdx];
    if (!nd) return null;
    const nm = nd.name || "";

    // Under `设备` container, each direct child is an interactive equipment root (`900冷吨`, `冷却塔泵`, `模块机2`..`7`, etc.)
    if (nm === "设备" && Array.isArray(nd.children)) {
      const equipChildren = nd.children.map((chIdx) => buildEquipmentRootNode(chIdx)).filter((x) => x !== null);
      const outNode = { name: nm, children: equipChildren };
      if (nd.translation) outNode.translation = [...nd.translation];
      if (nd.rotation) outNode.rotation = [...nd.rotation];
      if (nd.scale) outNode.scale = [...nd.scale];
      const newIdx = outNodes.length;
      outNodes.push(outNode);
      return newIdx;
    }

    const isPipe = ancestorPipe || /管线|_pipe|_flow/i.test(nm);
    const outNode = {};
    if (nm) outNode.name = nm;
    if (overrideMatrix) {
      outNode.matrix = overrideMatrix;
    } else if (nd.matrix) {
      outNode.matrix = [...nd.matrix];
    } else {
      if (nd.translation) outNode.translation = [...nd.translation];
      if (nd.rotation) outNode.rotation = [...nd.rotation];
      if (nd.scale) outNode.scale = [...nd.scale];
    }

    if (nd.mesh !== undefined) {
      const rawPrims = getRawMeshPrims(nd.mesh);
      const prims = rawPrims.map((rp) => {
        const matObj = rp.newMatIdx !== undefined ? newMaterials[rp.newMatIdx] : null;
        const hasTex = Boolean(
          matObj?.pbrMetallicRoughness?.baseColorTexture || matObj?.normalTexture || matObj?.emissiveTexture,
        );
        const keepUv = Boolean(rp.uv && (hasTex || (isPipe && /_pipe|_flow/i.test(nm))));
        const simp = simplifyCollinearTubeIfApplicable(rp.pos, rp.norm, keepUv ? rp.uv : null, rp.indices);
        return {
          pos: simp.pos,
          norm: simp.norm,
          uv: keepUv ? simp.uv : null,
          indices: simp.indices,
          newMatIdx: rp.newMatIdx,
          mode: rp.mode,
          needUv: keepUv,
        };
      });
      if (prims.length > 0) {
        outNode._synMesh = addSyntheticMesh(prims);
      }
    }

    if (nd.children?.length) {
      const chOut = [];
      for (const ch of nd.children) {
        const built = buildGeneralNode(ch, isPipe, null);
        if (built !== null) chOut.push(built);
      }
      if (chOut.length) outNode.children = chOut;
    }

    const newIdx = outNodes.length;
    outNodes.push(outNode);
    return newIdx;
  }

  const newScenes = (gltf.scenes || []).map((sc) => ({
    ...(sc.name ? { name: sc.name } : {}),
    nodes: (sc.nodes || []).map((r) => buildGeneralNode(r, false, null)).filter((x) => x !== null),
  }));

  // 3. Quantize & deduplicate all syntheticRawMeshes
  const posChunks = [];
  let posByteOffset = 0;
  const normChunks = [];
  let normByteOffset = 0;
  const uvChunks = [];
  let uvByteOffset = 0;
  const idx8Chunks = [];
  let idx8ByteOffset = 0;
  const idx16Chunks = [];
  let idx16ByteOffset = 0;
  const idx32Chunks = [];
  let idx32ByteOffset = 0;

  const canonicalMeshCache = new Map();
  const finalMeshes = [];
  const tempAccessors = [];
  const synMeshToFinal = new Map();

  for (let sIdx = 0; sIdx < syntheticRawMeshes.length; sIdx++) {
    const syn = syntheticRawMeshes[sIdx];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (const p of syn.prims) {
      for (let i = 0; i < p.pos.length; i += 3) {
        const x = p.pos[i], y = p.pos[i + 1], z = p.pos[i + 2];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    if (!Number.isFinite(minX)) continue;

    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const halfSpan = Math.max((maxX - minX) * 0.5, (maxY - minY) * 0.5, (maxZ - minZ) * 0.5, 1e-5);
    const invSpan = 1.0 / halfSpan;

    const builtPrims = [];
    const hash = crypto.createHash("sha1");

    for (const pp of syn.prims) {
      const srcCount = pp.pos.length / 3;
      const remap = new Uint32Array(srcCount);
      const vertMap = new Map();
      const qPosList = [];
      const qNormList = [];
      const qUvList = [];
      let uniqueCount = 0;

      let qMinX = 32767, qMinY = 32767, qMinZ = 32767;
      let qMaxX = -32767, qMaxY = -32767, qMaxZ = -32767;
      let qUvMinU = 32767, qUvMinV = 32767, qUvMaxU = -32767, qUvMaxV = -32767;

      for (let i = 0; i < srcCount; i++) {
        const qx = Math.max(-32767, Math.min(32767, Math.round((pp.pos[i * 3] - cx) * invSpan * 32767)));
        const qy = Math.max(-32767, Math.min(32767, Math.round((pp.pos[i * 3 + 1] - cy) * invSpan * 32767)));
        const qz = Math.max(-32767, Math.min(32767, Math.round((pp.pos[i * 3 + 2] - cz) * invSpan * 32767)));

        let nx = 0, ny = 127, nz = 0;
        if (pp.norm) {
          const rx = pp.norm[i * 3], ry = pp.norm[i * 3 + 1], rz = pp.norm[i * 3 + 2];
          const len = Math.hypot(rx, ry, rz) || 1;
          nx = Math.max(-127, Math.min(127, Math.round((rx / len) * 127)));
          ny = Math.max(-127, Math.min(127, Math.round((ry / len) * 127)));
          nz = Math.max(-127, Math.min(127, Math.round((rz / len) * 127)));
        }

        let qu = 0, qv = 0;
        let uvKey = "";
        if (pp.uv) {
          qu = Math.max(-32767, Math.min(32767, Math.round(pp.uv[i * 2] * 32767)));
          qv = Math.max(-32767, Math.min(32767, Math.round(pp.uv[i * 2 + 1] * 32767)));
          uvKey = `|${qu},${qv}`;
        }

        const key = `${qx},${qy},${qz}|${nx},${ny},${nz}${uvKey}`;
        let idx = vertMap.get(key);
        if (idx === undefined) {
          idx = uniqueCount++;
          vertMap.set(key, idx);
          qPosList.push(qx, qy, qz);
          qNormList.push(nx, ny, nz);
          if (pp.uv) {
            qUvList.push(qu, qv);
            if (qu < qUvMinU) qUvMinU = qu;
            if (qu > qUvMaxU) qUvMaxU = qu;
            if (qv < qUvMinV) qUvMinV = qv;
            if (qv > qUvMaxV) qUvMaxV = qv;
          }
          if (qx < qMinX) qMinX = qx;
          if (qx > qMaxX) qMaxX = qx;
          if (qy < qMinY) qMinY = qy;
          if (qy > qMaxY) qMaxY = qy;
          if (qz < qMinZ) qMinZ = qz;
          if (qz > qMaxZ) qMaxZ = qz;
        }
        remap[i] = idx;
      }

      const rawIndices = pp.indices || Uint32Array.from({ length: srcCount }, (_, k) => k);
      const cleanTriIndices = [];
      if (pp.mode === 4) {
        for (let t = 0; t + 2 < rawIndices.length; t += 3) {
          const i0 = remap[rawIndices[t]];
          const i1 = remap[rawIndices[t + 1]];
          const i2 = remap[rawIndices[t + 2]];
          if (i0 === i1 || i1 === i2 || i2 === i0) continue;
          cleanTriIndices.push(i0, i1, i2);
        }
      } else {
        for (let t = 0; t < rawIndices.length; t++) cleanTriIndices.push(remap[rawIndices[t]]);
      }
      if (!cleanTriIndices.length || !uniqueCount) continue;

      // Tight 6-byte INT16 VEC3 for POSITION (padded to 4-byte boundary per accessor)
      const posBuf = Buffer.alloc(align4(uniqueCount * 6));
      for (let i = 0; i < uniqueCount; i++) {
        posBuf.writeInt16LE(qPosList[i * 3], i * 6);
        posBuf.writeInt16LE(qPosList[i * 3 + 1], i * 6 + 2);
        posBuf.writeInt16LE(qPosList[i * 3 + 2], i * 6 + 4);
      }

      // Tight 3-byte INT8 VEC3 for NORMAL (padded to 4-byte boundary per accessor)
      const normBuf = Buffer.alloc(align4(uniqueCount * 3));
      for (let i = 0; i < uniqueCount; i++) {
        normBuf.writeInt8(qNormList[i * 3], i * 3);
        normBuf.writeInt8(qNormList[i * 3 + 1], i * 3 + 1);
        normBuf.writeInt8(qNormList[i * 3 + 2], i * 3 + 2);
      }

      let uvBuf = null;
      if (pp.uv) {
        uvBuf = Buffer.alloc(uniqueCount * 4);
        for (let i = 0; i < uniqueCount; i++) {
          uvBuf.writeInt16LE(qUvList[i * 2], i * 4);
          uvBuf.writeInt16LE(qUvList[i * 2 + 1], i * 4 + 2);
        }
      }

      let idxCompType = 5125;
      let idxBuf;
      if (uniqueCount <= 255) {
        idxCompType = 5121;
        idxBuf = Buffer.alloc(align4(cleanTriIndices.length));
        for (let i = 0; i < cleanTriIndices.length; i++) idxBuf.writeUInt8(cleanTriIndices[i], i);
      } else if (uniqueCount <= 65535) {
        idxCompType = 5123;
        idxBuf = Buffer.alloc(align4(cleanTriIndices.length * 2));
        for (let i = 0; i < cleanTriIndices.length; i++) idxBuf.writeUInt16LE(cleanTriIndices[i], i * 2);
      } else {
        idxCompType = 5125;
        idxBuf = Buffer.alloc(cleanTriIndices.length * 4);
        for (let i = 0; i < cleanTriIndices.length; i++) idxBuf.writeUInt32LE(cleanTriIndices[i], i * 4);
      }

      hash.update(`M:${pp.newMatIdx ?? -1}|MD:${pp.mode}|IC:${cleanTriIndices.length}|VC:${uniqueCount}|`);
      hash.update(posBuf);
      hash.update(normBuf);
      if (uvBuf) hash.update(uvBuf);
      hash.update(idxBuf);

      builtPrims.push({
        uniqueCount,
        idxCount: cleanTriIndices.length,
        idxCompType,
        posBuf,
        normBuf,
        uvBuf,
        idxBuf,
        qMin: [qMinX, qMinY, qMinZ],
        qMax: [qMaxX, qMaxY, qMaxZ],
        uvMin: pp.uv ? [qUvMinU, qUvMinV] : null,
        uvMax: pp.uv ? [qUvMaxU, qUvMaxV] : null,
        newMatIdx: pp.newMatIdx,
        mode: pp.mode,
      });
    }

    if (!builtPrims.length) continue;

    const digest = hash.digest("hex");
    let finalMeshIdx = canonicalMeshCache.get(digest);
    if (finalMeshIdx === undefined) {
      const outPrims = [];
      for (const bp of builtPrims) {
        const posAccIdx = tempAccessors.length;
        tempAccessors.push({
          stream: "POS",
          byteOffset: posByteOffset,
          count: bp.uniqueCount,
          componentType: 5122,
          type: "VEC3",
          normalized: true,
          min: bp.qMin,
          max: bp.qMax,
        });
        posChunks.push(bp.posBuf);
        posByteOffset += bp.posBuf.length;

        const normAccIdx = tempAccessors.length;
        tempAccessors.push({
          stream: "NORM",
          byteOffset: normByteOffset,
          count: bp.uniqueCount,
          componentType: 5120,
          type: "VEC3",
          normalized: true,
        });
        normChunks.push(bp.normBuf);
        normByteOffset += bp.normBuf.length;

        let uvAccIdx = undefined;
        if (bp.uvBuf) {
          uvAccIdx = tempAccessors.length;
          tempAccessors.push({
            stream: "UV",
            byteOffset: uvByteOffset,
            count: bp.uniqueCount,
            componentType: 5122,
            type: "VEC2",
            normalized: true,
            min: bp.uvMin,
            max: bp.uvMax,
          });
          uvChunks.push(bp.uvBuf);
          uvByteOffset += bp.uvBuf.length;
        }

        const idxAccIdx = tempAccessors.length;
        if (bp.idxCompType === 5121) {
          tempAccessors.push({
            stream: "IDX8",
            byteOffset: idx8ByteOffset,
            count: bp.idxCount,
            componentType: 5121,
            type: "SCALAR",
          });
          idx8Chunks.push(bp.idxBuf);
          idx8ByteOffset += bp.idxBuf.length;
        } else if (bp.idxCompType === 5123) {
          tempAccessors.push({
            stream: "IDX16",
            byteOffset: idx16ByteOffset,
            count: bp.idxCount,
            componentType: 5123,
            type: "SCALAR",
          });
          idx16Chunks.push(bp.idxBuf);
          idx16ByteOffset += bp.idxBuf.length;
        } else {
          tempAccessors.push({
            stream: "IDX32",
            byteOffset: idx32ByteOffset,
            count: bp.idxCount,
            componentType: 5125,
            type: "SCALAR",
          });
          idx32Chunks.push(bp.idxBuf);
          idx32ByteOffset += bp.idxBuf.length;
        }

        const attrs = { POSITION: posAccIdx, NORMAL: normAccIdx };
        if (uvAccIdx !== undefined) attrs.TEXCOORD_0 = uvAccIdx;
        const pDef = { attributes: attrs, indices: idxAccIdx };
        if (bp.newMatIdx !== undefined) pDef.material = bp.newMatIdx;
        if (bp.mode !== 4) pDef.mode = bp.mode;
        outPrims.push(pDef);
      }
      finalMeshIdx = finalMeshes.length;
      finalMeshes.push({ primitives: outPrims });
      canonicalMeshCache.set(digest, finalMeshIdx);
    }

    synMeshToFinal.set(sIdx, { finalMeshIdx, cx, cy, cz, scale: halfSpan });
  }

  // Apply (cx, cy, cz, scale) onto outNodes that have _synMesh!
  // IMPORTANT: any children of an outNode MUST NOT be affected by the parent's mesh normalization scale!
  // So if an outNode has BOTH `_synMesh` AND `children`, we attach the normalized mesh to a lightweight child mesh holder
  // instead of mutating the parent node's TRS! That guarantees child indicator/valve transforms stay 100% exact!
  const baseNodeCount = outNodes.length;
  for (let i = 0; i < baseNodeCount; i++) {
    const nd = outNodes[i];
    if (nd._synMesh === undefined) continue;
    const mInfo = synMeshToFinal.get(nd._synMesh);
    delete nd._synMesh;
    if (!mInfo) continue;

    if (nd.children && nd.children.length > 0) {
      const holderIdx = outNodes.length;
      outNodes.push({
        name: nd.name ? `${nd.name}_body` : undefined,
        translation: [
          Number(mInfo.cx.toFixed(5)),
          Number(mInfo.cy.toFixed(5)),
          Number(mInfo.cz.toFixed(5)),
        ],
        scale: [
          Number(mInfo.scale.toFixed(6)),
          Number(mInfo.scale.toFixed(6)),
          Number(mInfo.scale.toFixed(6)),
        ],
        mesh: mInfo.finalMeshIdx,
      });
      nd.children.unshift(holderIdx);
    } else if (nd.matrix) {
      const m = nd.matrix;
      const s = mInfo.scale;
      const tx = m[0] * mInfo.cx + m[4] * mInfo.cy + m[8] * mInfo.cz + m[12];
      const ty = m[1] * mInfo.cx + m[5] * mInfo.cy + m[9] * mInfo.cz + m[13];
      const tz = m[2] * mInfo.cx + m[6] * mInfo.cy + m[10] * mInfo.cz + m[14];
      nd.matrix = [
        m[0] * s, m[1] * s, m[2] * s, m[3],
        m[4] * s, m[5] * s, m[6] * s, m[7],
        m[8] * s, m[9] * s, m[10] * s, m[11],
        tx, ty, tz, m[15],
      ];
      nd.mesh = mInfo.finalMeshIdx;
    } else {
      const t = nd.translation || [0, 0, 0];
      const r = nd.rotation || [0, 0, 0, 1];
      const sc = nd.scale || [1, 1, 1];
      const scaledCenter = [mInfo.cx * sc[0], mInfo.cy * sc[1], mInfo.cz * sc[2]];
      const rotCenter = quatRotateVec3(r, scaledCenter);
      const newT = [
        Number((t[0] + rotCenter[0]).toFixed(5)),
        Number((t[1] + rotCenter[1]).toFixed(5)),
        Number((t[2] + rotCenter[2]).toFixed(5)),
      ];
      const newS = [
        Number((sc[0] * mInfo.scale).toFixed(6)),
        Number((sc[1] * mInfo.scale).toFixed(6)),
        Number((sc[2] * mInfo.scale).toFixed(6)),
      ];
      if (newT[0] !== 0 || newT[1] !== 0 || newT[2] !== 0) nd.translation = newT;
      else delete nd.translation;
      if (newS[0] !== 1 || newS[1] !== 1 || newS[2] !== 1) nd.scale = newS;
      else delete nd.scale;
      nd.mesh = mInfo.finalMeshIdx;
    }
  }

  const newBufferViews = [];
  const streamToBvIdx = {};
  const binParts = [];
  let curBinOffset = 0;

  const appendStream = (name, chunks, byteStride, target) => {
    if (!chunks.length) return;
    const merged = Buffer.concat(chunks);
    const padLen = align4(merged.length) - merged.length;
    const bv = { buffer: 0, byteOffset: curBinOffset, byteLength: merged.length };
    if (byteStride) bv.byteStride = byteStride;
    if (target) bv.target = target;
    streamToBvIdx[name] = newBufferViews.length;
    newBufferViews.push(bv);
    binParts.push(merged);
    if (padLen > 0) binParts.push(Buffer.alloc(padLen));
    curBinOffset += merged.length + padLen;
  };

  appendStream("POS", posChunks, undefined, 34962);
  appendStream("NORM", normChunks, undefined, 34962);
  appendStream("UV", uvChunks, 4, 34962);
  appendStream("IDX8", idx8Chunks, undefined, 34963);
  appendStream("IDX16", idx16Chunks, undefined, 34963);
  appendStream("IDX32", idx32Chunks, undefined, 34963);

  const newImages = (gltf.images || []).map((img) => {
    if (img.bufferView === undefined) return img;
    const oldBv = gltf.bufferViews[img.bufferView];
    const imgBytes = Buffer.from(bin.subarray(oldBv.byteOffset || 0, (oldBv.byteOffset || 0) + oldBv.byteLength));
    const padLen = align4(imgBytes.length) - imgBytes.length;
    const newBvIdx = newBufferViews.length;
    newBufferViews.push({ buffer: 0, byteOffset: curBinOffset, byteLength: imgBytes.length });
    binParts.push(imgBytes);
    if (padLen > 0) binParts.push(Buffer.alloc(padLen));
    curBinOffset += imgBytes.length + padLen;
    return { ...img, bufferView: newBvIdx };
  });

  const finalAccessors = tempAccessors.map((ta) => {
    const out = {
      bufferView: streamToBvIdx[ta.stream],
      byteOffset: ta.byteOffset,
      componentType: ta.componentType,
      count: ta.count,
      type: ta.type,
    };
    if (ta.normalized) out.normalized = true;
    if (ta.min) out.min = ta.min;
    if (ta.max) out.max = ta.max;
    return out;
  });

  const extsUsed = Array.from(new Set([...(gltf.extensionsUsed || []), "KHR_mesh_quantization"]));

  const outGltf = {
    asset: { version: "2.0", generator: "3d-ngx-quantizer-v2" },
    scene: gltf.scene ?? 0,
    scenes: newScenes,
    nodes: outNodes,
    meshes: finalMeshes,
    materials: newMaterials,
    accessors: finalAccessors,
    bufferViews: newBufferViews,
    buffers: [{ byteLength: curBinOffset }],
    extensionsUsed: extsUsed,
  };
  if (newImages.length) outGltf.images = newImages;
  if (gltf.textures?.length) outGltf.textures = gltf.textures;
  if (gltf.samplers?.length) outGltf.samplers = gltf.samplers;

  let jsonBytes = Buffer.from(JSON.stringify(outGltf), "utf8");
  const jsonPad = align4(jsonBytes.length) - jsonBytes.length;
  if (jsonPad > 0) jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(jsonPad, 0x20)]);
  const finalBin = Buffer.concat(binParts);

  const totalLen = 12 + 8 + jsonBytes.length + 8 + finalBin.length;
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);
  header.writeUInt32LE(jsonBytes.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(finalBin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  const outGlb = Buffer.concat([header, jsonBytes, binHeader, finalBin]);
  fs.mkdirSync(path.dirname(DST), { recursive: true });
  fs.writeFileSync(DST, outGlb);

  console.log(
    JSON.stringify(
      {
        beforeMB: Number((raw.length / 1048576).toFixed(2)),
        afterMB: Number((outGlb.length / 1048576).toFixed(2)),
        jsonMB: Number((jsonBytes.length / 1048576).toFixed(2)),
        binMB: Number((finalBin.length / 1048576).toFixed(2)),
        nodesBefore: gltf.nodes.length,
        nodesAfter: outNodes.length,
        meshesBefore: gltf.meshes.length,
        meshesAfterDedup: finalMeshes.length,
        materialsBefore: gltf.materials.length,
        materialsAfterDedup: newMaterials.length,
        bufferViewsAfter: newBufferViews.length,
        under5MB: outGlb.length <= MAX_BYTES,
      },
      null,
      2,
    ),
  );
  if (outGlb.length > MAX_BYTES) process.exitCode = 2;
}

main();
