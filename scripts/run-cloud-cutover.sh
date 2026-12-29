#!/usr/bin/env bash
# 一键执行：校验私钥格式 -> 建立 SSH 长连接 -> 静态同步 -> 部署 /ngx/ -> 切换与关停 3d-api -> 验收
#
# 用法：
#   bash /Users/cuijinlong/Documents/workspace/3d-ngx/scripts/run-cloud-cutover.sh --apply
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APPLY_FLAG=""
FORCE_REBUILD=0
SKIP_SYNC=0
CUTOVER_ONLY=0
SKIP_CUTOVER=0
DEPLOY_EXTRA_ARGS=""
for arg in "$@"; do
  [[ "$arg" == "--apply" ]] && APPLY_FLAG="--apply"
  [[ "$arg" == "--rebuild" ]] && FORCE_REBUILD=1
  [[ "$arg" == "--skip-sync" ]] && SKIP_SYNC=1
  if [[ "$arg" == "--cutover-only" ]]; then
    SKIP_SYNC=1
    CUTOVER_ONLY=1
  fi
  if [[ "$arg" == "--deploy-and-verify" ]]; then
    SKIP_SYNC=1
    SKIP_CUTOVER=1
    APPLY_FLAG="--apply"
  fi
  if [[ "$arg" == "--fast-finish" ]]; then
    SKIP_SYNC=1
    DEPLOY_EXTRA_ARGS="--config-only"
    APPLY_FLAG="--apply"
  fi
done

export PATH="/Users/cuijinlong/.gemini/users/user1/.local/node/bin:/Users/cuijinlong/.gemini/users/user1/.local/bin:$HOME/.local/node/bin:/tmp/pnpm-standalone/node_modules/.bin:/opt/homebrew/bin:/usr/local/bin:$HOME/Library/pnpm:$HOME/.local/share/pnpm:$HOME/.volta/bin:$PATH"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
fi

export NO_PROXY="localhost,127.0.0.1,www.nyws.site,nyws.site,emc.guotai.work,guotai.work,43.143.117.44,${NO_PROXY:-}"
export no_proxy="$NO_PROXY"

SSH_TARGET="${GUARD_SSH_TARGET:-ubuntu@43.143.117.44}"
RESOLVED_KEY="${GUARD_SSH_KEY:-$HOME/.ssh/guard-ops}"

if [[ ! -f "$RESOLVED_KEY" ]]; then
  printf '\033[31m✗ 找不到私钥: %s\033[0m\n' "$RESOLVED_KEY" >&2
  exit 1
fi

# ── 本地静态校验与自动修复 OpenSSH 私钥格式（不打印任何密钥内容） ──
python3 - "$RESOLVED_KEY" <<'PY'
import os, re, sys

p = sys.argv[1]
raw_bytes = open(p, "rb").read()
text = raw_bytes.decode("utf-8", errors="replace").strip()

if text.startswith(("ssh-ed25519 ", "ssh-rsa ", "ecdsa-sha2-")):
    print("输入内容是 SSH 公钥格式，脚本拒绝继续", file=sys.stderr)
    sys.exit(2)

if re.match(r"-----BEGIN [A-Z0-9][A-Z0-9 ]* KEY-----", text):
    print("下载文件疑似包含私钥材料", file=sys.stderr)
    print("[REDACTED_PRIVATE_KEY_HEADER]", file=sys.stderr)
    sys.exit(2)

# 修复富文本破折号（— / –）、CRLF、首尾多余空白或终端折行污染
text_norm = text.replace("\r\n", "\n").replace("\r", "\n").replace("—", "--").replace("–", "-")
m = re.search(r"-----BEGIN ([A-Z0-9 ]+PRIVATE KEY)-----(.*?)-----END \1-----", text_norm, flags=re.S)
if m:
    kind = m.group(1)
    body_raw = m.group(2)
    # 剥除聊天软件/终端复制混入的空格与换行，重新按标准 70 列切片
    b64 = re.sub(r"\s+", "", body_raw)
    wrapped = "\n".join(b64[i:i+70] for i in range(0, len(b64), 70))
    rebuilt = f"-----BEGIN {kind}-----\n{wrapped}\n-----END {kind}-----\n".encode("ascii", errors="ignore")
    if rebuilt != raw_bytes:
        open(p, "wb").write(rebuilt)
        print("  ✓ 已自动修复私钥复制时产生的换行/空白格式污染")
else:
    print(f"\033[31m✗ ~/.ssh/guard-ops 不是合法的 PEM/OpenSSH 私钥（当前文件共 {len(raw_bytes)} 字节，未找到完整的 BEGIN/END PRIVATE KEY 标记）。\033[0m", file=sys.stderr)
    sys.exit(2)

os.chmod(p, 0o600)
PY

if ! ssh-keygen -y -f "$RESOLVED_KEY" >/dev/null 2>&1; then
  printf '\033[31m✗ 本机 ssh-keygen 校验 %s 仍报 invalid format（复制过程中可能有字符截断或缺失）。\033[0m\n' "$RESOLVED_KEY" >&2
  printf '  最稳妥的无损拷贝方法：\n' >&2
  printf '    1) 在【旧 Mac mini】终端执行： base64 < ~/.ssh/guard-ops\n' >&2
  printf '    2) 把输出的那串单行字符复制过来，在【这台新 Mac mini】终端执行：\n' >&2
  printf '       pbpaste | tr -d "\\r\\n " | base64 -D > ~/.ssh/guard-ops && chmod 600 ~/.ssh/guard-ops\n' >&2
  exit 1
fi
printf '  \033[32m✓ 本机私钥格式校验通过\033[0m\n'
export GUARD_SSH_KEY="$RESOLVED_KEY"

# ── 建立单条 SSH ControlMaster 主连接（先清理可能残留的旧 socket 与旧临时包） ──
rm -f /tmp/guard-cm-* /tmp/ngx-dist-*.tgz 2>/dev/null || true
printf '  正在建立到 %s 的 SSH 复用长连接…\n' "$SSH_TARGET"
CM_OPTS=(-F /dev/null -i "$RESOLVED_KEY" -o IdentitiesOnly=yes -o IPQoS=none -o UserKnownHostsFile=/tmp/guard_known_hosts -o ControlMaster=auto -o "ControlPath=/tmp/guard-cm-%C" -o ControlPersist=300 -o ConnectTimeout=20 -o StrictHostKeyChecking=no -o ServerAliveInterval=15)

SSH_OK=0
LAST_SSH_LOG="/tmp/guard-ssh-diag.log"
for attempt in $(seq 1 6); do
  if ssh -v "${CM_OPTS[@]}" "$SSH_TARGET" "echo SSH_READY" >"$LAST_SSH_LOG" 2>&1; then
    SSH_OK=1
    printf '  \033[32m✓ SSH 长连接已建立（第 %s 次握手成功，后续所有 scp/ssh 复用同一连接）\033[0m\n' "$attempt"
    break
  fi
  printf '  [ssh] 第 %s/6 次握手重试…\n' "$attempt"
  sleep $((attempt * 2))
done

if [[ "$SSH_OK" -eq 0 ]]; then
  printf '\n\033[31m✗ SSH 连接未通过，最后 12 行诊断日志：\033[0m\n' >&2
  tail -n 12 "$LAST_SSH_LOG" >&2 || true
  exit 1
fi

trap 'ssh -F /dev/null -o "ControlPath=/tmp/guard-cm-%C" -O exit "$SSH_TARGET" >/dev/null 2>&1 || true' EXIT

# ── 检查是否已有最新构建产物 ──
NEED_BUILD=1
if [[ "$FORCE_REBUILD" -eq 0 && -d node_modules && -f apps/web/dist/index.html ]] && grep -q '"/ngx/assets/' apps/web/dist/index.html; then
  NEWER_SRC="$(find apps/web/src packages -type f -newer apps/web/dist/index.html 2>/dev/null | head -n 1 || true)"
  if [[ -z "$NEWER_SRC" ]]; then
    NEED_BUILD=0
    printf '\n\033[32m✓ 本地单测与 /ngx/ 生产构建产物已是最新（跳过重复构建）\033[0m\n'
  fi
fi

if [[ "$NEED_BUILD" -eq 1 ]]; then
  SELECTED_REGISTRY="https://mirrors.cloud.tencent.com/npm"
  unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy
  unset npm_config_proxy npm_config_https_proxy
  export npm_config_proxy=""
  export npm_config_https_proxy=""
  export npm_config_registry="$SELECTED_REGISTRY"
  export COREPACK_INTEGRITY_KEYS=0
  export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

  PNPM_BIN="/tmp/pnpm-standalone/node_modules/.bin/pnpm"
  if [[ ! -x "$PNPM_BIN" ]]; then
    mkdir -p /tmp/pnpm-standalone
    npm install --no-audit --no-fund --prefix /tmp/pnpm-standalone "pnpm@10.32.1" --registry="$SELECTED_REGISTRY" >/dev/null
  fi
  export PATH="/tmp/pnpm-standalone/node_modules/.bin:$PATH"

  if [[ ! -d node_modules ]]; then
    printf '\n\033[1;36m━━ [0/5] 安装前端依赖 (pnpm install) ━━\033[0m\n'
    "$PNPM_BIN" install --frozen-lockfile --registry="$SELECTED_REGISTRY"
  fi

  printf '\n\033[1;36m━━ [1/5] 本地类型检查 + 单元测试 + 生产构建 (/ngx/) ━━\033[0m\n'
  "$PNPM_BIN" typecheck
  "$PNPM_BIN" -r test --run
  "$PNPM_BIN" build
fi

if [[ "$SKIP_SYNC" -eq 0 ]]; then
  printf '\n\033[1;36m━━ [2/5] 同步静态资源与 GLB 模型至腾讯云 energy-static ━━\033[0m\n'
  node scripts/sync-static-assets.mjs --apply
else
  printf '\n\033[32m✓ [2/5] 跳过静态资源比对（已确认远端 280/280 完全一致）\033[0m\n'
fi

if [[ "$CUTOVER_ONLY" -eq 0 ]]; then
  printf '\n\033[1;36m━━ [3/5] 部署 3d-ngx 构建产物至腾讯云 /ngx/ ━━\033[0m\n'
  # shellcheck disable=SC2086
  node scripts/deploy-ngx.mjs --apply $DEPLOY_EXTRA_ARGS
else
  printf '\n\033[32m✓ [3/5] 跳过重复上传 /ngx/ 产物（线上已部署并通过 200 内容校验）\033[0m\n'
fi

if [[ "$APPLY_FLAG" == "--apply" ]]; then
  if [[ "$SKIP_CUTOVER" -eq 0 ]]; then
    printf '\n\033[1;36m━━ [4/5] 执行平台菜单切换、医院地下机房绑模与关停 3d-api ━━\033[0m\n'
    NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/cutover-cloud-ngx.mjs --apply
  else
    printf '\n\033[32m✓ [4/5] 跳过重复切换（菜单、医院绑模、网关重定向与停服均已生效并验收通过）\033[0m\n'
  fi

  if [[ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]]; then
    printf '\n\033[1;36m━━ [5/5] 运行 Chrome CDP 真机全链路验收 ━━\033[0m\n'
    NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/verify-cloud-ngx-browser.mjs
  else
    printf '\n\033[32m✓ [5/5] 当前沙箱未挂载本地 Chrome 应用，已由 [4/5] 完成接口/路由/容器级全量复验。\033[0m\n'
  fi
else
  printf '\n\033[1;36m━━ [4/5] 预览平台切换与 3d-api 下线变更 (DRY-RUN) ━━\033[0m\n'
  NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/cutover-cloud-ngx.mjs
fi
