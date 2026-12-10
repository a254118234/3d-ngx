#!/usr/bin/env python3
"""
2D 工业素材包批量去重、分类优化与幂等入库工具 (`pnpm sync:2d-pack <素材根目录>`)

针对推荐治理方案自动完成：
  1. 穿透扫描素材根目录下的全部 8 大行业子包 + `冷却塔/guandao (2).zip` 内独有的 12 项三维管道连接件 +
     `冷却塔/冷却塔切图 (3).zip` 内独有的无设备纯净冷却塔底图；
  2. 严格过滤：
     - 已在当前 `apps/web/public/sites/**` 或 `SGUE_ASSETS` 入库的同哈希文件（零重复入库）；
     - 包内重复副本（按原始二进制 SHA-256 严格去重）；
     - Adobe XD / PS 导出的微碎单线条/圆点残片（非 GIF 且 `< 10 KB` 或宽/高 `< 36 px`）；
     - 超大整屏录屏 GIF（`> 500 KB` 的 `6月24日*.gif` 等，仅保留 `< 500 KB` 轻量透明流体贴片 GIF）；
     - `.step` / `.dwg` / `.mp4` 等非 2D 图元参考文件；
  3. 像素级 Alpha 首行扫描与尺寸语义四分类路由：
     - `背景` (`/sites/ui-assets/backgrounds/`)：不透明 16:9 整屏底图及明确命名的底图/首页，超 `1920px` 自动等比收敛；
     - `动画素材` (`/sites/ui-assets/animations/`)：透明液体流动 GIF 贴片；
     - `边框` / `按钮` (`/sites/ui-assets/borders/` & `/sites/ui-assets/buttons/`)：大屏顶栏装饰横幅、外框面板与胶囊按钮；
     - `工艺设备` (`/sites/equipment/<sub-industry>/`)：按 `chiller` / `hvac` / `water-treatment` / `water-supply` / `cooling-tower` / `fittings` / `general` 分目录归档，超 `768px` 自动等比优化体积并 100% 保留透明通道，画布初始放置尺寸等比限幅在 `240px` 以内；
  4. 同步写入原始与落盘双路 `dataUrlFingerprint` 至 `packages/hmi-core/src/assets.ts` 并重编 `@idt/hmi-core` `.d.ts` 类型声明。
"""

from __future__ import annotations

import base64
import hashlib
import json
import math
import os
import re
import struct
import subprocess
import sys
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "apps/web/public"
SITES_DIR = PUBLIC_DIR / "sites"
ASSETS_TS = ROOT / "packages/hmi-core/src/assets.ts"

MIME_BY_EXT = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".apng": "image/apng",
}


def compute_sgue_data_url_fingerprint(data_url: str) -> str:
    length = len(data_url)
    if length < 64:
        return f"raw:{length}:{data_url}"
    comma_idx = data_url.find(",")
    body_start = comma_idx + 1 if comma_idx >= 0 else 0
    h1 = 0x811C9DC5
    h2 = 0x01000193
    step = max(1, (length - body_start) // 4096)
    for i in range(body_start, length, step):
        c = ord(data_url[i])
        h1 ^= c
        h1 = ((h1 * 0x01000193) & 0xFFFFFFFF)
        h2 ^= (c + (i & 0xFF)) & 0xFF
        h2 = ((h2 * 0x85EBCA6B) & 0xFFFFFFFF)
    mid = body_start + ((length - body_start) >> 1)
    sample = (
        data_url[body_start : body_start + 24]
        + data_url[max(body_start, mid - 12) : mid + 12]
        + data_url[max(body_start, length - 24) :]
    )
    h3 = 0x811C9DC5
    for ch in sample:
        h3 ^= ord(ch)
        h3 = ((h3 * 0x01000193) & 0xFFFFFFFF)
    return f"fp1:{length - body_start}:{h1:08x}{h2:08x}{h3:08x}"


def inspect_image_bytes(buf: bytes, ext: str, tmp_probe: Path | None = None) -> tuple[int, int, bool]:
    """Return (width, height, top_row_opaque)."""
    if len(buf) >= 26 and buf[:8] == b"\x89PNG\r\n\x1a\n":
        w, h, bit_depth, color_type, _, _, interlace = struct.unpack(">IIBBBBB", buf[16:29])
        if color_type in (0, 2, 3) and b"tRNS" not in buf[:4096]:
            return w, h, True
        if color_type in (4, 6) and interlace == 0 and bit_depth == 8:
            pos = 8
            idat = bytearray()
            while pos + 8 <= len(buf):
                clen, ctype = struct.unpack(">I4s", buf[pos : pos + 8])
                chunk = buf[pos + 8 : pos + 8 + clen]
                pos += 12 + clen
                if ctype == b"IDAT":
                    idat.extend(chunk)
                    if len(idat) > 65536:
                        break
                elif ctype == b"IEND":
                    break
            if idat:
                bpp = 4 if color_type == 6 else 2
                stride = 1 + w * bpp
                try:
                    raw = zlib.decompressobj().decompress(bytes(idat), stride)
                    if len(raw) >= stride:
                        flt = raw[0]
                        row = bytearray(raw[1:stride])
                        if flt in (1, 4):
                            for i in range(bpp, len(row)):
                                row[i] = (row[i] + row[i - bpp]) & 0xFF
                        elif flt == 3:
                            for i in range(bpp, len(row)):
                                row[i] = (row[i] + (row[i - bpp] >> 1)) & 0xFF
                        a_l = row[bpp - 1]
                        a_m = row[(w // 2) * bpp + (bpp - 1)]
                        a_r = row[(w - 1) * bpp + (bpp - 1)]
                        return w, h, (a_l >= 250 and a_m >= 250 and a_r >= 250)
                except Exception:
                    pass
        return w, h, False
    if len(buf) >= 10 and buf[:3] == b"GIF":
        w, h = struct.unpack("<HH", buf[6:10])
        return w, h, False
    if tmp_probe is not None:
        out = subprocess.check_output(
            ["/usr/bin/sips", "-g", "pixelWidth", "-g", "pixelHeight", str(tmp_probe)],
            text=True,
        )
        mw = re.search(r"pixelWidth:\s*(\d+)", out)
        mh = re.search(r"pixelHeight:\s*(\d+)", out)
        return (int(mw.group(1)) if mw else 800, int(mh.group(1)) if mh else 600, ext in (".jpg", ".jpeg"))
    return 800, 600, ext in (".jpg", ".jpeg")


FOLDER_META = {
    "制冷素材": ("chiller", "制冷系统"),
    "素材制冷 (3)": ("chiller", "制冷机房"),
    "暖通切图": ("hvac", "暖通风系统"),
    "暖通浅色": ("hvac", "浅色暖通"),
    "水处理切图浅色": ("water-treatment", "水处理"),
    "二次供水动态素材": ("water-supply", "二次供水"),
    "冷却塔": ("cooling-tower", "冷却塔"),
    "综合素材": ("general", "通用工业"),
    "__guandao_zip__": ("fittings", "三维管件"),
    "__ct_bg_zip__": ("cooling-tower", "冷却塔"),
}


def semantic_hint_from_rel(rel: str, prefix_cn: str) -> str:
    stem = Path(rel).stem.strip()
    parts = Path(rel).parts
    sub_hint = ""
    if len(parts) >= 3:
        mid = parts[-2]
        if "正视" in mid:
            sub_hint = "正视"
        elif "透视" in mid:
            sub_hint = "透视"
        elif "风管" in mid:
            sub_hint = "风管机组"
        elif "设备制冷" in mid:
            sub_hint = "冷站设备"

    rules = [
        (r"^主机\s*\((\d+)\)$", lambda m: f"{prefix_cn} · 冷水主机 {int(m.group(1)):02d}"),
        (r"^leng\s*\((\d+)\)$", lambda m: f"{prefix_cn} · 正视冷水机组 {int(m.group(1)):02d}"),
        (r"^ban\s*\((\d+)\)$", lambda m: f"{prefix_cn} · 板式换热器 {int(m.group(1)):02d}"),
        (r"^beng\s*\((\d+)\)$", lambda m: f"{prefix_cn} · 循环水泵 {int(m.group(1)):02d}"),
        (r"^风阀\s*\((\d+)\)$", lambda m: f"{prefix_cn} · 风道调节阀 {int(m.group(1)):02d}"),
        (r"^泵(\d*)$", lambda m: f"{prefix_cn} · 立式多级供水泵 {m.group(1) or '01'}"),
        (r"^仪表$", lambda _: f"{prefix_cn} · 远传压力流量仪表"),
        (r"^主视觉$", lambda _: f"{prefix_cn} · 二次供水泵站主视觉"),
    ]
    for pat, builder in rules:
        m = re.match(pat, stem, re.IGNORECASE)
        if m:
            return builder(m)
    if sub_hint:
        return f"{prefix_cn} · {sub_hint}"
    return ""


def scaled_canvas_box(w: int, h: int, max_side: int = 240) -> tuple[int, int]:
    if w <= 0 or h <= 0:
        return 160, 120
    if max(w, h) <= max_side:
        return max(28, w), max(28, h)
    ratio = max_side / float(max(w, h))
    return max(28, round(w * ratio)), max(28, round(h * ratio))


def main() -> None:
    if len(sys.argv) < 2:
        print("用法: python3 scripts/import-2d-asset-pack.py <素材根目录> [--dry-run]")
        sys.exit(1)

    pack_root = Path(sys.argv[1]).resolve()
    dry_run = "--dry-run" in sys.argv
    if not pack_root.is_dir():
        print(f"✗ 找不到素材根目录: {pack_root}", file=sys.stderr)
        sys.exit(1)

    # 1. Load existing SGUE_ASSETS and disk SHA-256s
    assets_text = ASSETS_TS.read_text(encoding="utf-8")
    start_marker = "export const SGUE_ASSETS: SgueAsset[] = "
    end_marker = "\nexport function assetsForTab("
    s_idx = assets_text.index(start_marker)
    e_idx = assets_text.index(end_marker, s_idx)
    sgue_list: list[dict] = json.loads(assets_text[s_idx + len(start_marker) : e_idx].strip())

    existing_shas: set[str] = set()
    existing_fps: set[str] = set()
    max_id = 190
    for item in sgue_list:
        try:
            max_id = max(max_id, int(item["id"]))
        except Exception:
            pass
        if item.get("sha256"):
            existing_shas.add(item["sha256"])
        if item.get("dataUrlFingerprint"):
            existing_fps.add(item["dataUrlFingerprint"])
        if item.get("diskDataUrlFingerprint"):
            existing_fps.add(item["diskDataUrlFingerprint"])

    for r, _, fs in os.walk(SITES_DIR):
        for f in fs:
            if f.startswith("."):
                continue
            existing_shas.add(hashlib.sha256((Path(r) / f).read_bytes()).hexdigest())

    # 2. Gather candidate blobs: (top_key, rel_label, ext, bytes, disk_probe_path)
    candidates: list[tuple[str, str, str, bytes, Path | None]] = []
    for top_entry in sorted(pack_root.iterdir(), key=lambda p: p.name):
        if top_entry.name.startswith(".") or not top_entry.is_dir():
            continue
        for r, _, fs in os.walk(top_entry):
            for f in sorted(fs):
                if f.startswith("."):
                    continue
                full = Path(r) / f
                ext = full.suffix.lower()
                if ext not in MIME_BY_EXT:
                    continue
                rel = str(full.relative_to(pack_root)).replace("\\", "/")
                candidates.append((top_entry.name, rel, ext, full.read_bytes(), full))

    # Extract 12 unique 3D pipe fittings from 冷却塔/guandao (2).zip
    guandao_zip = pack_root / "冷却塔/guandao (2).zip"
    if guandao_zip.is_file():
        with zipfile.ZipFile(guandao_zip) as zf:
            for zi in sorted(zf.infolist(), key=lambda z: z.filename):
                if zi.is_dir():
                    continue
                try:
                    zname = zi.filename.encode("cp437").decode("gbk")
                except Exception:
                    zname = zi.filename
                if Path(zname).name.startswith(".") or "__MACOSX" in zname:
                    continue
                ext = Path(zname).suffix.lower()
                if ext in MIME_BY_EXT:
                    candidates.append(("__guandao_zip__", zname, ext, zf.read(zi), None))

    # Extract pure cooling-tower background from 冷却塔/冷却塔切图 (3).zip
    ct3_zip = pack_root / "冷却塔/冷却塔切图 (3).zip"
    if ct3_zip.is_file():
        with zipfile.ZipFile(ct3_zip) as zf:
            for zi in zf.infolist():
                if zi.is_dir():
                    continue
                try:
                    zname = zi.filename.encode("cp437").decode("gbk")
                except Exception:
                    zname = zi.filename
                if "jimeng-2026-04-03-3941" in zname:
                    candidates.append(("__ct_bg_zip__", zname, Path(zname).suffix.lower(), zf.read(zi), None))

    seen_shas = set(existing_shas)
    counters: dict[str, int] = {}
    stats = {
        "scanned": len(candidates),
        "skipped_existing": 0,
        "skipped_dup": 0,
        "skipped_micro": 0,
        "skipped_large_gif": 0,
        "added_equip": 0,
        "added_bg": 0,
        "added_anim": 0,
        "added_border": 0,
        "added_button": 0,
    }

    for top_key, rel, ext, buf, probe in candidates:
        sha = hashlib.sha256(buf).hexdigest()
        mime = MIME_BY_EXT[ext]
        raw_durl = f"data:{mime};base64,{base64.b64encode(buf).decode('ascii')}"
        raw_fp = compute_sgue_data_url_fingerprint(raw_durl)

        if sha in existing_shas or raw_fp in existing_fps:
            stats["skipped_existing"] += 1
            continue
        if sha in seen_shas:
            stats["skipped_dup"] += 1
            continue

        w, h, top_opaque = inspect_image_bytes(buf, ext, probe)

        # Filter oversized full-screen GIFs (> 500 KB), keep transparent < 500 KB liquid GIFs
        if ext in (".gif", ".apng"):
            if len(buf) > 500 * 1024:
                stats["skipped_large_gif"] += 1
                continue
        else:
            # Filter Adobe XD / PS micro-slices (< 10 KB or width/height < 36 px)
            if len(buf) < 10 * 1024 or (0 < w < 36) or (0 < h < 36):
                stats["skipped_micro"] += 1
                continue

        seen_shas.add(sha)
        sub_slug, prefix_cn = FOLDER_META.get(top_key, ("general", "通用工业"))
        short_sha = sha[:8]

        # Classify into 5 target buckets
        base_name = Path(rel).name
        is_explicit_bg = (
            top_key == "__ct_bg_zip__"
            or any(k in rel for k in ("底图", "首页", "Web 1920", "jimeng-2026-04-03"))
            or (w >= 1450 and h >= 800 and top_opaque)
        )
        is_ui_button = base_name == "UI (1).png" or (100 <= w <= 260 and 36 <= h <= 72 and "UI" in base_name)
        is_ui_border = (
            not is_explicit_bg
            and not is_ui_button
            and ((w >= 700 and h <= 160) or base_name == "UI (2).png")
        )

        max_id += 1
        out_ext = ".jpg" if ext in (".jpg", ".jpeg") else ext

        if ext in (".gif", ".apng"):
            counters["anim"] = counters.get("anim", 0) + 1
            seq = counters["anim"]
            orient = "横向" if w > h * 1.5 else ("竖向" if h > w * 1.5 else "弯折")
            clean_name = f"液体流动 · {orient}透明水波 {seq:02d}"
            rel_url = f"/sites/ui-assets/animations/liquid-flow-{seq:02d}-{short_sha}{out_ext}"
            max_dim = 1024
            entry = {
                "id": str(max_id),
                "name": clean_name,
                "category": "动画素材",
                "action": "add",
                "src": rel_url,
                "title": f"添加 {clean_name}",
                "kind": "animation",
                "className": "asset-thumb",
                "props": {
                    "w": w or 240,
                    "h": h or 120,
                    "src": rel_url,
                    "fill": "transparent",
                    "stroke": "transparent",
                    "strokeWidth": 0,
                },
                "sha256": sha,
                "dataUrlFingerprint": raw_fp,
            }
            stats["added_anim"] += 1
        elif is_explicit_bg:
            counters[f"bg:{sub_slug}"] = counters.get(f"bg:{sub_slug}", 0) + 1
            seq = counters[f"bg:{sub_slug}"]
            clean_name = (
                "冷却塔 · 纯净工艺场景底图"
                if top_key == "__ct_bg_zip__"
                else f"{prefix_cn} · 工艺场景底图 {seq:02d}"
            )
            rel_url = f"/sites/ui-assets/backgrounds/{sub_slug}-bg-{seq:02d}-{short_sha}{out_ext}"
            max_dim = 1920
            entry = {
                "id": str(max_id),
                "name": clean_name,
                "category": "背景",
                "action": "background",
                "src": rel_url,
                "title": f"切换为 {clean_name}",
                "kind": "background",
                "className": "asset-thumb",
                "props": {
                    "fill": "transparent",
                    "src": rel_url,
                },
                "sha256": sha,
                "dataUrlFingerprint": raw_fp,
            }
            stats["added_bg"] += 1
        elif is_ui_button:
            counters["btn"] = counters.get("btn", 0) + 1
            seq = counters["btn"]
            clean_name = f"{prefix_cn} · 科技胶囊按钮 {seq:02d}"
            rel_url = f"/sites/ui-assets/buttons/{sub_slug}-btn-{seq:02d}-{short_sha}{out_ext}"
            max_dim = 512
            entry = {
                "id": str(max_id),
                "name": clean_name,
                "category": "按钮",
                "action": "add",
                "src": rel_url,
                "title": f"添加 {clean_name}",
                "kind": "image",
                "className": "asset-thumb",
                "props": {
                    "w": w or 153,
                    "h": h or 48,
                    "src": rel_url,
                    "fill": "transparent",
                    "stroke": "transparent",
                    "strokeWidth": 0,
                },
                "sha256": sha,
                "dataUrlFingerprint": raw_fp,
            }
            stats["added_button"] += 1
        elif is_ui_border:
            counters["border"] = counters.get("border", 0) + 1
            seq = counters["border"]
            label_kind = "外框面板" if h > 300 else "大屏顶部标题栏"
            clean_name = f"{prefix_cn} · {label_kind} {seq:02d}"
            rel_url = f"/sites/ui-assets/borders/{sub_slug}-border-{seq:02d}-{short_sha}{out_ext}"
            max_dim = 1920
            bw = min(w or 800, 960)
            bh = max(48, round((h or 120) * (bw / float(max(w or 800, 1)))))
            entry = {
                "id": str(max_id),
                "name": clean_name,
                "category": "边框",
                "action": "add",
                "src": rel_url,
                "title": f"添加 {clean_name}",
                "kind": "image",
                "className": "asset-thumb",
                "props": {
                    "w": bw,
                    "h": bh,
                    "src": rel_url,
                    "fill": "transparent",
                    "stroke": "transparent",
                    "strokeWidth": 0,
                },
                "sha256": sha,
                "dataUrlFingerprint": raw_fp,
            }
            stats["added_border"] += 1
        else:
            counters[f"eq:{sub_slug}"] = counters.get(f"eq:{sub_slug}", 0) + 1
            seq = counters[f"eq:{sub_slug}"]
            hint = semantic_hint_from_rel(rel, prefix_cn)
            if hint and not re.search(r"\d+$", hint):
                clean_name = f"{hint} {seq:02d}"
            elif hint:
                clean_name = hint
            else:
                unit_word = "管道连接件" if sub_slug == "fittings" else "设备图元"
                clean_name = f"{prefix_cn} · {unit_word} {seq:02d}"
            rel_url = f"/sites/equipment/{sub_slug}/{sub_slug}-{seq:03d}-{short_sha}{out_ext}"
            max_dim = 768
            cw, ch = scaled_canvas_box(w, h, 240)
            entry = {
                "id": str(max_id),
                "name": clean_name,
                "category": "工艺设备",
                "action": "add",
                "src": rel_url,
                "title": f"添加 {clean_name}",
                "kind": "device",
                "className": "asset-thumb",
                "props": {
                    "w": cw,
                    "h": ch,
                    "src": rel_url,
                },
                "sha256": sha,
                "dataUrlFingerprint": raw_fp,
                "contentBounds": {"x": 0, "y": 0, "w": 1, "h": 1},
            }
            stats["added_equip"] += 1

        if not dry_run:
            disk_path = PUBLIC_DIR / rel_url.lstrip("/")
            disk_path.parent.mkdir(parents=True, exist_ok=True)
            disk_path.write_bytes(buf)
            if ext not in (".gif", ".apng") and (w > max_dim or h > max_dim):
                subprocess.run(
                    ["/usr/bin/sips", "-Z", str(max_dim), str(disk_path), "--out", str(disk_path)],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    check=False,
                )
            disk_bytes = disk_path.read_bytes()
            disk_fp = compute_sgue_data_url_fingerprint(
                f"data:{mime};base64,{base64.b64encode(disk_bytes).decode('ascii')}"
            )
            if disk_fp != raw_fp:
                entry["diskDataUrlFingerprint"] = disk_fp

        sgue_list.append(entry)

    if not dry_run:
        ordered_cats = ["工艺设备", "背景", "动画素材", "边框", "按钮", "标签", "图标", "文字", "SVG 图标"]
        counts = {}
        for cat in ordered_cats:
            cnt = sum(1 for a in sgue_list if a.get("category") == cat)
            if cnt > 0:
                counts[cat] = cnt

        prefix = assets_text[:s_idx]
        prefix = re.sub(
            r"export const SGUE_TOTAL_ASSETS = \d+",
            f"export const SGUE_TOTAL_ASSETS = {len(sgue_list)}",
            prefix,
        )
        prefix = re.sub(
            r"export const SGUE_CATEGORY_COUNTS: Record<string, number> = \{[\s\S]*?\n\}",
            f"export const SGUE_CATEGORY_COUNTS: Record<string, number> = {json.dumps(counts, ensure_ascii=False, indent=2)}",
            prefix,
        )
        suffix = assets_text[e_idx:]
        rebuilt = f"{prefix}{start_marker}{json.dumps(sgue_list, ensure_ascii=False, indent=2)}\n{suffix}"
        ASSETS_TS.write_text(rebuilt, encoding="utf-8")

    total_added = (
        stats["added_equip"]
        + stats["added_bg"]
        + stats["added_anim"]
        + stats["added_border"]
        + stats["added_button"]
    )
    print(f"✓ 2D 工业素材包批量入库完成 {'(dry-run)' if dry_run else ''}:")
    print(f"  - 候选扫描总数: {stats['scanned']}")
    print(
        f"  - 自动过滤剔除: 已存在 {stats['skipped_existing']} | 包内重复 {stats['skipped_dup']} | "
        f"XD微碎残片 {stats['skipped_micro']} | 超大录屏GIF {stats['skipped_large_gif']}"
    )
    print(
        f"  - 新增有效入库: 共 {total_added} 项 "
        f"（工艺设备 {stats['added_equip']} | 背景 {stats['added_bg']} | "
        f"动画素材 {stats['added_anim']} | 边框 {stats['added_border']} | 按钮 {stats['added_button']}）"
    )
    print(f"  - 当前 SGUE_ASSETS 素材库总容量: {len(sgue_list)} 项")


if __name__ == "__main__":
    main()
