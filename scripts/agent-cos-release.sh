#!/usr/bin/env bash
set -euo pipefail

# 3d-ngx Agent 的受限 COS 发布入口。
# 凭据必须来自本机 ~/.config/guard-agent-cos.env，不能把密钥写入仓库或命令行。
# 默认只做构建和清单预演，明确传 --apply 才会上传。

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${GUARD_COS_ENV_FILE:-$HOME/.config/guard-agent-cos.env}"
APPLY=0
FORCE=0

for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --force) FORCE=1 ;;
    --env-file=*) ENV_FILE="${arg#*=}" ;;
    -h|--help)
      cat <<'HELP'
用法：bash scripts/agent-cos-release.sh [--apply] [--force] [--env-file=/path/to/env]

默认只执行 typecheck、测试、明文构建和 COS 清单预演。
--apply 通过受限 CAM 子用户上传到平台 COS 桶。
--force 让 COS 全量覆盖上传，需与 --apply 一起使用。
HELP
      exit 0
      ;;
    *) echo "未知参数：$arg" >&2; exit 2 ;;
  esac
done

if [[ ! -f "$ENV_FILE" ]]; then
  echo "缺少 COS 凭据文件：$ENV_FILE" >&2
  exit 1
fi
FILE_MODE="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || stat -f '%A' "$ENV_FILE")"
if [[ "$FILE_MODE" != "600" ]]; then
  echo "COS 凭据文件必须是 600 权限：$ENV_FILE" >&2
  exit 1
fi
FILE_UID="$(stat -c '%u' "$ENV_FILE" 2>/dev/null || stat -f '%u' "$ENV_FILE")"
if [[ "$FILE_UID" != "$(id -u)" ]]; then
  echo "COS 凭据文件必须属于当前用户：$ENV_FILE" >&2
  exit 1
fi

cd "$ROOT_DIR"
export GUARD_COS_ENV_FILE="$ENV_FILE"

run_pnpm() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm "$@"
  else
    npm exec --yes pnpm@10.32.1 -- "$@"
  fi
}

echo '[agent-cos] 运行类型检查'
run_pnpm typecheck

echo '[agent-cos] 运行测试'
run_pnpm test

echo '[agent-cos] 明文构建'
run_pnpm build

echo '[agent-cos] 预演 COS 文件清单'
node scripts/sync-cos-assets.mjs

if [[ "$APPLY" -ne 1 ]]; then
  echo '[agent-cos] 预演完成。确认无误后执行 bash scripts/agent-cos-release.sh --apply'
  exit 0
fi

SYNC_ARGS=(--apply)
if [[ "$FORCE" -eq 1 ]]; then
  SYNC_ARGS+=(--force)
fi
echo '[agent-cos] 开始上传到受限 COS 桶'
node scripts/sync-cos-assets.mjs "${SYNC_ARGS[@]}"

echo '[agent-cos] 发布完成，进行公开入口探测'
PUBLIC_BASE="$(awk -F= '/^[[:space:]]*(export[[:space:]]+)?COS_PUBLIC_BASE=/{v=$2; sub(/^[[:space:]]*["'"']/,"",v); sub(/["'"'][[:space:]]*$/, "", v); print v; exit}' "$ENV_FILE")"
if [[ -n "$PUBLIC_BASE" ]]; then
  curl --fail --silent --show-error --location --max-time 20 \
    -o /dev/null -w '[agent-cos] public bridge HTTP %{http_code}\n' \
    "$PUBLIC_BASE/ngx/twin-api-bridge-v3.js"
fi

# Agent 交接流程固定使用域名验收，不调用旧的 ubuntu SSH 发布入口。
VERIFY_BASE="${GUARD_DOMAIN:-https://emc.guotai.work}"
VERIFY_BASE="${VERIFY_BASE%/}"
for VERIFY_PATH in /healthz /ngx/; do
  curl --fail --silent --show-error --location --max-time 20 \
    -o /dev/null -w "[agent-cos] ${VERIFY_BASE}${VERIFY_PATH} HTTP %{http_code}\n" \
    "${VERIFY_BASE}${VERIFY_PATH}"
done
