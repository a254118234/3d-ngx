#!/usr/bin/env python3
"""
convert-portalcam-ply-to-splat.py —— PortalCam 3DGS PLY -> WebGL2 32-byte .splat 烘焙工具

功能：
  1. 读取 PortalCam 导出的 binary_little_endian 3DGS PLY（point_cloud_1.ply / point_cloud.ply + 可选 environment.ply）；
  2. 执行精确的右手坐标系变换：PortalCam Z-up (xp, yp, zp) -> WebGL Y-up (xp, zp, -yp)，
     并同步左乘四元数 q_rx(-90°) = (√0.5, -√0.5, 0, 0) 旋转每个高斯椭球的主轴方向；
  3. 解码 SH 0 阶球谐颜色、Sigmoid 不透明度、指数尺度 exp(scale_0..2)，剔除极低透明度噪点；
  4. 输出标准 32 字节/高斯点 .splat 二进制文件，并输出归一化空间下的核心包围盒与推荐视角预设。
"""

from __future__ import annotations

import argparse
import json
import math
import shutil
import struct
from pathlib import Path
from typing import List, Tuple

SH_C0 = 0.28209479177387814
INV_SQRT2 = math.sqrt(0.5)


def parse_ply_header(raw: bytes) -> Tuple[int, List[str], int]:
    marker = b"end_header\n"
    idx = raw.find(marker)
    header_end = idx + len(marker)
    if idx < 0:
        marker_crlf = b"end_header\r\n"
        idx = raw.find(marker_crlf)
        if idx < 0:
            raise ValueError("无效的 PLY 文件：未找到 end_header")
        header_end = idx + len(marker_crlf)

    header_text = raw[:idx].decode("ascii", errors="replace")
    vertex_count = 0
    props: List[str] = []
    in_vertex = False
    for line in header_text.splitlines():
        parts = line.strip().split()
        if not parts:
            continue
        if parts[0] == "format" and parts[1] != "binary_little_endian":
            raise ValueError(f"仅支持 binary_little_endian PLY，当前为: {parts[1]}")
        if parts[0] == "element":
            in_vertex = parts[1] == "vertex"
            if in_vertex:
                vertex_count = int(parts[2])
        elif parts[0] == "property" and in_vertex:
            if parts[1] not in ("float", "float32"):
                raise ValueError(f"预期 float 属性，实际遇到: {line}")
            props.append(parts[2])
    if vertex_count <= 0 or not props:
        raise ValueError("PLY 头部未声明有效 vertex 元素")
    return vertex_count, props, header_end


def extract_splats_from_ply(
    ply_path: Path,
    min_alpha_u8: int = 5,
    max_scale_m: float = 12.0,
) -> Tuple[List[Tuple[float, bytes]], List[float], List[float], List[float]]:
    raw = ply_path.read_bytes()
    vertex_count, props, data_offset = parse_ply_header(raw)
    prop_idx = {name: i for i, name in enumerate(props)}
    required = [
        "x", "y", "z",
        "f_dc_0", "f_dc_1", "f_dc_2",
        "opacity",
        "scale_0", "scale_1", "scale_2",
        "rot_0", "rot_1", "rot_2", "rot_3",
    ]
    for rk in required:
        if rk not in prop_idx:
            raise ValueError(f"{ply_path.name} 缺少必需 3DGS 属性: {rk}")

    ix, iy, iz = prop_idx["x"], prop_idx["y"], prop_idx["z"]
    idc0, idc1, idc2 = prop_idx["f_dc_0"], prop_idx["f_dc_1"], prop_idx["f_dc_2"]
    iop = prop_idx["opacity"]
    is0, is1, is2 = prop_idx["scale_0"], prop_idx["scale_1"], prop_idx["scale_2"]
    ir0, ir1, ir2, ir3 = prop_idx["rot_0"], prop_idx["rot_1"], prop_idx["rot_2"], prop_idx["rot_3"]

    stride = len(props) * 4
    body = memoryview(raw)[data_offset : data_offset + vertex_count * stride]
    unpack_fmt = f"<{len(props)}f"
    pack_splat = struct.Struct("<6f8B").pack

    records: List[Tuple[float, bytes]] = []
    xs: List[float] = []
    ys: List[float] = []
    zs: List[float] = []

    exp = math.exp
    sqrt = math.sqrt
    isfinite = math.isfinite

    for row in struct.iter_unpack(unpack_fmt, body):
        xp = row[ix]
        yp = row[iy]
        zp = row[iz]
        if not (isfinite(xp) and isfinite(yp) and isfinite(zp)):
            continue

        op_raw = row[iop]
        if op_raw < -6.0:
            continue
        op_clamped = 20.0 if op_raw > 20.0 else (-20.0 if op_raw < -20.0 else op_raw)
        alpha_f = 1.0 / (1.0 + exp(-op_clamped))
        a_u8 = int(alpha_f * 255.0 + 0.5)
        if a_u8 < min_alpha_u8:
            continue
        if a_u8 > 255:
            a_u8 = 255

        # PortalCam Z-up -> WebGL Y-up: R_x(-90°) => (xp, zp, -yp)
        xw = xp
        yw = zp
        zw = -yp

        s0_raw = row[is0]
        s1_raw = row[is1]
        s2_raw = row[is2]
        sx = exp(4.0 if s0_raw > 4.0 else (-12.0 if s0_raw < -12.0 else s0_raw))
        sy = exp(4.0 if s1_raw > 4.0 else (-12.0 if s1_raw < -12.0 else s1_raw))
        sz = exp(4.0 if s2_raw > 4.0 else (-12.0 if s2_raw < -12.0 else s2_raw))
        if sx > max_scale_m or sy > max_scale_m or sz > max_scale_m:
            sx = min(sx, max_scale_m)
            sy = min(sy, max_scale_m)
            sz = min(sz, max_scale_m)

        # SH DC -> RGB [0..255]
        r_i = int((0.5 + SH_C0 * row[idc0]) * 255.0 + 0.5)
        g_i = int((0.5 + SH_C0 * row[idc1]) * 255.0 + 0.5)
        b_i = int((0.5 + SH_C0 * row[idc2]) * 255.0 + 0.5)
        r_u8 = 0 if r_i < 0 else (255 if r_i > 255 else r_i)
        g_u8 = 0 if g_i < 0 else (255 if g_i > 255 else g_i)
        b_u8 = 0 if b_i < 0 else (255 if b_i > 255 else b_i)

        # Quaternion q_webgl = q_rx(-90°) ⊗ q_ply
        qw = row[ir0]
        qx = row[ir1]
        qy = row[ir2]
        qz = row[ir3]
        nw = INV_SQRT2 * (qw + qx)
        nx = INV_SQRT2 * (qx - qw)
        ny = INV_SQRT2 * (qy + qz)
        nz = INV_SQRT2 * (qz - qy)
        qlen = sqrt(nw * nw + nx * nx + ny * ny + nz * nz)
        if qlen > 1e-8 and isfinite(qlen):
            inv_q = 1.0 / qlen
            if nw < 0.0:
                inv_q = -inv_q
            nw *= inv_q
            nx *= inv_q
            ny *= inv_q
            nz *= inv_q
        else:
            nw, nx, ny, nz = 1.0, 0.0, 0.0, 0.0

        rw_u8 = max(0, min(255, int(nw * 128.0 + 128.5)))
        rx_u8 = max(0, min(255, int(nx * 128.0 + 128.5)))
        ry_u8 = max(0, min(255, int(ny * 128.0 + 128.5)))
        rz_u8 = max(0, min(255, int(nz * 128.0 + 128.5)))

        # Default back-to-front key along default overview eye ray (+0.4, +0.45, +0.8)
        sort_depth = 0.4 * xw + 0.45 * yw + 0.8 * zw
        packed = pack_splat(
            xw, yw, zw,
            sx, sy, sz,
            r_u8, g_u8, b_u8, a_u8,
            rw_u8, rx_u8, ry_u8, rz_u8,
        )
        records.append((sort_depth, packed))
        xs.append(xw)
        ys.append(yw)
        zs.append(zw)

    return records, xs, ys, zs


def percentile_sorted(vals: List[float], q01: float) -> float:
    if not vals:
        return 0.0
    idx = max(0, min(len(vals) - 1, int(round(q01 * (len(vals) - 1)))))
    return vals[idx]


def main() -> int:
    ap = argparse.ArgumentParser(description="Convert PortalCam 3DGS PLY to WebGL2 .splat")
    ap.add_argument(
        "--source-dir",
        default="/Volumes/ACASIS/文档/高斯泼贱/output",
        help="PortalCam output 根目录",
    )
    ap.add_argument(
        "--ply-name",
        default="point_cloud_1.ply",
        help="主点云 PLY 文件名（默认 LOD1: point_cloud_1.ply，兼顾 50 万高斯清晰度与 ~15MB 秒开体积）",
    )
    ap.add_argument(
        "--include-env",
        action="store_true",
        default=True,
        help="同时合并 environment.ply 环境背景高斯",
    )
    ap.add_argument(
        "--out-splat",
        default="/Users/cuijinlong/Documents/workspace/3d-ngx/apps/web/public/models/demo_portalcam_gsplat.splat",
        help="输出 .splat 路径",
    )
    ap.add_argument(
        "--out-thumb",
        default="/Users/cuijinlong/Documents/workspace/3d-ngx/apps/web/public/models/demo_portalcam_gsplat_thumb.jpg",
        help="输出缩略图路径",
    )
    args = ap.parse_args()

    src_root = Path(args.source_dir)
    iter_dir = src_root / "ply-result" / "point_cloud" / "iteration_100"
    main_ply = iter_dir / args.ply_name
    if not main_ply.is_file():
        raise FileNotFoundError(f"未找到主 3DGS PLY 文件: {main_ply}")

    main_records, xs, ys, zs = extract_splats_from_ply(main_ply, min_alpha_u8=5, max_scale_m=8.0)
    env_count = 0
    env_ply = iter_dir / "environment.ply"
    if args.include_env and env_ply.is_file():
        env_records, _, _, _ = extract_splats_from_ply(env_ply, min_alpha_u8=8, max_scale_m=24.0)
        env_count = len(env_records)
        all_records = env_records + main_records
    else:
        all_records = main_records

    # Sort ascending by camera-ray coordinate (far/negative first, near/positive last)
    all_records.sort(key=lambda item: item[0])

    out_splat = Path(args.out_splat)
    out_splat.parent.mkdir(parents=True, exist_ok=True)
    with out_splat.open("wb") as f:
        for _, chunk in all_records:
            f.write(chunk)

    thumb_src = src_root / "render" / "thumb.jpg"
    if thumb_src.is_file() and args.out_thumb:
        out_thumb = Path(args.out_thumb)
        out_thumb.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(thumb_src, out_thumb)

    xs_sorted = sorted(xs)
    ys_sorted = sorted(ys)
    zs_sorted = sorted(zs)
    p02_x, p98_x = percentile_sorted(xs_sorted, 0.02), percentile_sorted(xs_sorted, 0.98)
    p02_y, p98_y = percentile_sorted(ys_sorted, 0.02), percentile_sorted(ys_sorted, 0.98)
    p02_z, p98_z = percentile_sorted(zs_sorted, 0.02), percentile_sorted(zs_sorted, 0.98)
    cx = 0.5 * (p02_x + p98_x)
    cy = 0.5 * (p02_y + p98_y)
    cz = 0.5 * (p02_z + p98_z)
    span = max(p98_x - p02_x, p98_y - p02_y, p98_z - p02_z, 0.001)
    norm_scale = 6.2 / span

    # Inspect capture trajectory in WebGL Y-up normalized coordinates
    poses_path = src_root / "render" / "assets" / "poses.json"
    pose_summary = None
    if poses_path.is_file():
        try:
            poses = json.loads(poses_path.read_text(encoding="utf-8"))
            if isinstance(poses, list) and poses:
                sample_idxs = [0, len(poses) // 4, len(poses) // 2, (3 * len(poses)) // 4, len(poses) - 1]
                mapped_samples = []
                for idx in sample_idxs:
                    p = poses[idx]
                    pos = p.get("position") or p.get("pos") or (p[:3] if isinstance(p, list) else None)
                    if isinstance(pos, list) and len(pos) >= 3:
                        wx, wy, wz = float(pos[0]), float(pos[2]), -float(pos[1])
                        nx = round((wx - cx) * norm_scale, 3)
                        ny = round((wy - cy) * norm_scale, 3)
                        nz = round((wz - cz) * norm_scale, 3)
                        mapped_samples.append({"idx": idx, "world": [round(wx, 2), round(wy, 2), round(wz, 2)], "norm": [nx, ny, nz]})
                pose_summary = {"totalPoses": len(poses), "samples": mapped_samples}
        except Exception:
            pose_summary = None

    summary = {
        "sourcePly": str(main_ply),
        "mainSplats": len(main_records),
        "envSplats": env_count,
        "totalSplats": len(all_records),
        "fileBytes": out_splat.stat().st_size,
        "fileMB": round(out_splat.stat().st_size / (1024 * 1024), 2),
        "coreBoundsWorldYUp": {
            "x": [round(p02_x, 3), round(p98_x, 3)],
            "y": [round(p02_y, 3), round(p98_y, 3)],
            "z": [round(p02_z, 3), round(p98_z, 3)],
        },
        "coreCenterWorldYUp": [round(cx, 3), round(cy, 3), round(cz, 3)],
        "normScale": round(norm_scale, 5),
        "coreBoundsNorm": {
            "x": [round((p02_x - cx) * norm_scale, 3), round((p98_x - cx) * norm_scale, 3)],
            "y": [round((p02_y - cy) * norm_scale, 3), round((p98_y - cy) * norm_scale, 3)],
            "z": [round((p02_z - cz) * norm_scale, 3), round((p98_z - cz) * norm_scale, 3)],
        },
        "poses": pose_summary,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
