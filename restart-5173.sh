#!/usr/bin/env bash

export PATH="/Users/cuijinlong/.gemini/users/user1/.local/node/bin:/Users/cuijinlong/.gemini/users/user1/.local/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/Library/pnpm:$HOME/.nvm/current/bin:$PATH"

cd /Users/cuijinlong/Documents/workspace/3d-ngx || exit 1

echo "1) 正在清理占着 5173 / 5174 / 5175 的所有旧进程..."
PIDS=$(lsof -t -iTCP:5173 -iTCP:5174 -iTCP:5175 -sTCP:LISTEN 2>/dev/null || true)
if [ -n "$PIDS" ]; then
  for p in $PIDS; do
    kill -9 "$p" 2>/dev/null || true
  done
  sleep 0.6
  echo "   已彻底关闭旧进程 PID: $PIDS"
else
  echo "   当前无残留监听进程"
fi

echo "2) 正在清理 Vite 临时预编译缓存..."
rm -rf apps/web/node_modules/.vite

echo "3) 正在启动 http://localhost:5173（直连腾讯云 https://43.143.117.44）..."
export VITE_TB_BASE_URL="${VITE_TB_BASE_URL:-https://43.143.117.44}"
export NO_PROXY="localhost,127.0.0.1,43.143.117.44,www.nyws.site,nyws.site"
export no_proxy="$NO_PROXY"
export HTTP_PROXY=""
export HTTPS_PROXY=""
export ALL_PROXY=""
export http_proxy=""
export https_proxy=""
export all_proxy=""
exec pnpm --filter @idt/web exec vite --host 0.0.0.0 --port 5173 --strictPort
