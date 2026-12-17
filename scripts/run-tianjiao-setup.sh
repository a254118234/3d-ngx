#!/usr/bin/env bash
# 天骄科技园 · 主数据净空建档 + ThingsBoard 标准 2D/3D 大屏绑定 + 节点验收
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

APPLY_FLAG=""
DEPLOY_CLOUD=0
SKIP_SIM_FLAG=""
for arg in "$@"; do
  [[ "$arg" == "--apply" ]] && APPLY_FLAG="--apply"
  [[ "$arg" == "--deploy-cloud" ]] && DEPLOY_CLOUD=1
  [[ "$arg" == "--skip-sim" ]] && SKIP_SIM_FLAG="--skip-sim"
done

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/Library/pnpm:$HOME/.local/share/pnpm:$HOME/.volta/bin:$PATH"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
fi

export NO_PROXY="localhost,127.0.0.1,www.nyws.site,nyws.site,43.143.117.44,${NO_PROXY:-}"
export no_proxy="$NO_PROXY"
export COREPACK_INTEGRITY_KEYS=0
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

if [[ -x "/tmp/pnpm-standalone/node_modules/.bin/pnpm" ]]; then
  PNPM_CMD=("/tmp/pnpm-standalone/node_modules/.bin/pnpm")
elif command -v pnpm >/dev/null 2>&1; then
  PNPM_CMD=("pnpm")
else
  PNPM_CMD=("npx" "--yes" "pnpm@10.32.1")
fi

printf '\n\033[1;36m━━ [Step A] 本地校验 ThingsBoard 2D/3D 绑定契约（typecheck + 单测 + 构建） ━━\033[0m\n'
"${PNPM_CMD[@]}" typecheck
"${PNPM_CMD[@]}" -r test --run
"${PNPM_CMD[@]}" build

printf '\n\033[1;36m━━ [Step B] 执行天骄科技园平台主数据净空重建与 2D/3D 大屏绑定 ━━\033[0m\n'
# shellcheck disable=SC2086
node scripts/setup-tianjiao-clean.mjs $APPLY_FLAG $SKIP_SIM_FLAG

if [[ "$APPLY_FLAG" == "--apply" && "$DEPLOY_CLOUD" -eq 1 ]]; then
  printf '\n\033[1;36m━━ [Step C] 同步实景模型(sx5h_real_campus.glb / 路网线框)并发布上云验收 ━━\033[0m\n'
  node scripts/sync-static-assets.mjs --apply --only models
  bash scripts/run-cloud-cutover.sh --apply --skip-sync
elif [[ "$APPLY_FLAG" == "--apply" ]]; then
  printf '\n\033[32m✓ 天骄科技园主数据与 2D/3D 大屏已在平台就绪！\033[0m\n'
  printf '  - 本机秒级打开调试: bash /Users/cuijinlong/Documents/workspace/3d-ngx/scripts/dev-local.sh\n'
  printf '  - 阶段节点推送上云: 在命令后追加 --deploy-cloud\n'
fi
