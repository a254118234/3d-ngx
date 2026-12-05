#!/usr/bin/env bash
# 本地前端秒级开发调试入口：
#   - 静态资产与 36MB GLB 模型直接从本机 apps/web/public 毫秒级读取
#   - /api 与 /api/ws 遥测自动代理至 https://www.nyws.site（可通过 VITE_TB_BASE_URL 覆盖）
#   - 日常开发在 http://localhost:5173 实时热更新，阶段节点再跑 run-cloud-cutover.sh 上云
#
# 用法：
#   bash /Users/cuijinlong/Documents/workspace/3d-ngx/scripts/dev-local.sh
set -euo pipefail

cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

export PATH="/opt/homebrew/bin:/usr/local/bin:/Users/cuijinlong/.gemini/users/user1/.local/node/bin:$HOME/.local/node/bin:$HOME/Library/pnpm:$HOME/.local/share/pnpm:$HOME/.volta/bin:$PATH"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  # shellcheck disable=SC1090
  source "$HOME/.nvm/nvm.sh"
fi

export NO_PROXY="localhost,127.0.0.1,www.nyws.site,nyws.site,43.143.117.44,${NO_PROXY:-}"
export no_proxy="$NO_PROXY"
export COREPACK_INTEGRITY_KEYS=0
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0

PNPM_BIN="$(command -v pnpm || true)"
if [[ -x "/tmp/pnpm-standalone/node_modules/.bin/pnpm" ]]; then
  PNPM_BIN="/tmp/pnpm-standalone/node_modules/.bin/pnpm"
elif [[ -z "$PNPM_BIN" ]]; then
  mkdir -p /tmp/pnpm-standalone
  npm install --no-audit --no-fund --prefix /tmp/pnpm-standalone "pnpm@10.32.1" --registry="https://mirrors.cloud.tencent.com/npm" >/dev/null
  PNPM_BIN="/tmp/pnpm-standalone/node_modules/.bin/pnpm"
fi

export VITE_TB_BASE_URL="${VITE_TB_BASE_URL:-https://www.nyws.site}"
printf '\033[1;36m[dev-local]\033[0m 本地开发服务启动中 → http://localhost:5173\n'
printf '  后端 API / WS 代理目标: %s\n' "$VITE_TB_BASE_URL"
printf '  三维模型与静态资产来源: 本机 apps/web/public（零跨境传输耗时）\n\n'

exec "$PNPM_BIN" --filter @idt/web dev
