#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright The NYWS Authors
# SPDX-License-Identifier: Apache-2.0 AND BUSL-1.1
"""给 Java 源文件批量补 SPDX 头（幂等，可重复跑）。

头的样子（按模块区分）：

    guard-core / guard-app / src/main/templates   —— Fork 自 ThingsBoard，保留上游归属
        // SPDX-FileCopyrightText: Copyright The ThingsBoard Authors
        // SPDX-FileCopyrightText: Copyright The NYWS Authors
        // SPDX-License-Identifier: Apache-2.0 AND BUSL-1.1

    guard-energy / tools                          —— NYWS 原创
        // SPDX-FileCopyrightText: Copyright The NYWS Authors
        // SPDX-License-Identifier: Apache-2.0 AND BUSL-1.1

为什么必须分模块：Apache-2.0 §4(c) 要求保留上游版权声明，删掉即违约；
但给原创代码挂别人的版权同样不实。所以「派生加、原创不加」。

设计要点（都是踩过才知道的）：

1. **不碰构建产物。** `target/` 下也有 .java（protoc 生成），改它们既没用，
   还会在下次构建时被覆盖，甚至干扰增量编译。默认排除。
2. **幂等。** 已含 SPDX 行的文件直接跳过；fork 模块缺上游行时只补那一行，
   不重写整个头。
3. **保留 BOM 与换行风格。** 一堆中文注释的文件里混一个 BOM 或 CRLF 变 LF，
   diff 会变成整文件重写，评审时根本看不出真正改了什么。
4. **插在最顶部**，在 `package` / `import` / 文件级 javadoc 之前 ——
   SPDX 规范要求它是文件第一个注释块。
5. **默认干跑。** 只有显式 `--apply` 才写盘。

用法：
    python3 scripts/add-spdx-headers.py --root ../iot-rule-engine/guard-server
    python3 scripts/add-spdx-headers.py --root ../iot-rule-engine/guard-server --apply
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

NYWS_LINE = "// SPDX-FileCopyrightText: Copyright The NYWS Authors"
TB_LINE = "// SPDX-FileCopyrightText: Copyright The ThingsBoard Authors"
LICENSE_LINE = "// SPDX-License-Identifier: Apache-2.0 AND BUSL-1.1"

# 从 ThingsBoard 4.4.0 fork 出来的模块（改名前是 org.thingsboard.*）。
# 新增 fork 模块时改这里，不要改成「全部文件都加」。
FORK_PREFIXES = ("guard-core/", "guard-app/", "src/main/templates/")

BOM = b"\xef\xbb\xbf"
MARKER = "SPDX-FileCopyrightText"

SKIP_DIRS = {"target", ".git", "node_modules", "build", "out"}


def iter_java_files(root: Path):
    for path in sorted(root.rglob("*.java")):
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        if path.is_file():
            yield path


def build_header(newline: bytes, is_fork: bool) -> bytes:
    lines = [TB_LINE, NYWS_LINE] if is_fork else [NYWS_LINE]
    lines.append(LICENSE_LINE)
    return newline.join(line.encode("utf-8") for line in lines) + newline + newline


def detect_newline(body: bytes) -> bytes:
    first_newline = body.find(b"\n")
    if first_newline > 0 and body[first_newline - 1:first_newline] == b"\r":
        return b"\r\n"
    return b"\n"


def write_atomic(path: Path, payload: bytes) -> None:
    # 先写临时文件再原子替换：中途失败不会留下半个文件
    tmp = path.with_suffix(path.suffix + ".spdx-tmp")
    try:
        tmp.write_bytes(payload)
        tmp.replace(path)
    except OSError:
        tmp.unlink(missing_ok=True)
        raise


def process(path: Path, root: Path, apply: bool) -> str:
    """返回 one of: updated / repaired / already / binary / empty / error"""
    try:
        data = path.read_bytes()
    except OSError as exc:
        print(f"[error] 读取失败 {path}: {exc}", file=sys.stderr)
        return "error"

    if not data:
        return "empty"

    # Java 源码正常不含 NUL；含了就说明不是文本源码，别碰
    if b"\x00" in data[:8192]:
        return "binary"

    body = data
    has_bom = body.startswith(BOM)
    if has_bom:
        body = body[len(BOM):]

    rel = path.relative_to(root).as_posix()
    is_fork = rel.startswith(FORK_PREFIXES)
    newline = detect_newline(body)
    text = body.decode("utf-8", errors="ignore")

    if MARKER in text[:4096]:
        # fork 模块但缺上游归属行 —— 只补这一行，不重写整个头
        if is_fork and TB_LINE not in text[:4096]:
            prefix = NYWS_LINE.encode("utf-8")
            if body.startswith(prefix):
                out = (BOM if has_bom else b"") + TB_LINE.encode("utf-8") + newline + body
                if apply:
                    try:
                        write_atomic(path, out)
                    except OSError as exc:
                        print(f"[error] 写入失败 {path}: {exc}", file=sys.stderr)
                        return "error"
                return "repaired"
        return "already"

    out = (BOM if has_bom else b"") + build_header(newline, is_fork) + body
    if apply:
        try:
            write_atomic(path, out)
        except OSError as exc:
            print(f"[error] 写入失败 {path}: {exc}", file=sys.stderr)
            return "error"
    return "updated"


def main() -> int:
    parser = argparse.ArgumentParser(description="批量补 SPDX 头（默认干跑）")
    parser.add_argument("--root", required=True, help="扫描根目录，如 ../iot-rule-engine/guard-server")
    parser.add_argument("--apply", action="store_true", help="实际写盘；不加则只统计")
    args = parser.parse_args()

    root = Path(args.root).expanduser().resolve()
    if not root.is_dir():
        print(f"[error] 不是目录：{root}", file=sys.stderr)
        return 2

    stats = {"updated": 0, "repaired": 0, "already": 0, "binary": 0, "empty": 0, "error": 0}
    for path in iter_java_files(root):
        stats[process(path, root, args.apply)] += 1

    mode = "已写入" if args.apply else "干跑（未写盘）"
    print(f"[{mode}] 根目录 {root}")
    print(f"  扫描 .java       : {sum(stats.values())}")
    print(f"  新增完整头       : {stats['updated']}")
    print(f"  仅补上游归属行   : {stats['repaired']}")
    print(f"  已有，跳过       : {stats['already']}")
    print(f"  非文本，跳过     : {stats['binary']}")
    print(f"  空文件，跳过     : {stats['empty']}")
    print(f"  失败             : {stats['error']}")
    if not args.apply and (stats["updated"] or stats["repaired"]):
        print("\n确认无误后加 --apply 执行。")
    return 1 if stats["error"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
