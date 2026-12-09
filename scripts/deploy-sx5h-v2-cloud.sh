#!/usr/bin/env bash
#
# deploy-sx5h-v2-cloud.sh —— 五院可视化大屏 v2 一键部署、解锁与全链路冒烟验收总控脚本
#
set -euo pipefail

export JAVA_HOME="${JAVA_HOME:-/Library/Java/JavaVirtualMachines/jdk-25.jdk/Contents/Home}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$JAVA_HOME/bin:/Users/cuijinlong/.gemini/users/user1/.local/node/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

NGX_ROOT="/Users/cuijinlong/Documents/workspace/3d-ngx"
IOT_ROOT="/Users/cuijinlong/Documents/workspace/iot-rule-engine"
LOG_DIR="$NGX_ROOT/logs"
mkdir -p "$LOG_DIR"
DEPLOY_LOG="$LOG_DIR/cloud-deploy-latest.log"

exec > >(tee "$DEPLOY_LOG") 2>&1

HOST_IP="${GUARD_HOST:-43.143.117.44}"
PRIMARY_DOMAIN="${GUARD_DOMAIN:-www.nyws.site}"
SSH_KEY="${GUARD_SSH_KEY:-/Users/cuijinlong/.ssh/guard-ops}"
SSH_TARGET="${GUARD_SSH_TARGET:-ubuntu@${HOST_IP}}"

step() { printf '\n\033[1;36m━━ %s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
die()  { printf '  \033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

printf '日志实时落盘路径: %s\n' "$DEPLOY_LOG"

# ── 1. 本地预构建产物门禁 ──────────────────────────────────────────
step "1/5 本地预构建产物与 CAFEBEEF 密文门禁核验"
[[ -f "$NGX_ROOT/apps/web/dist/index.html" ]] || die "缺少 $NGX_ROOT/apps/web/dist/index.html"
grep -Eq '"(https://[^"]+\.cos\.[^"]+\.myqcloud\.com)?/ngx/assets/' "$NGX_ROOT/apps/web/dist/index.html" || die "dist/index.html 资源路径既不是 /ngx/assets/ 也不是 COS /ngx/assets/"
GLB_LOCAL_BYTES="$(wc -c < "$NGX_ROOT/apps/web/public/models/sx5h_basement_plant.glb" | tr -d ' ')"
[[ "$GLB_LOCAL_BYTES" -le 5242880 ]] || die "本地 sx5h_basement_plant.glb 超过 5 MB (${GLB_LOCAL_BYTES} 字节)"
ok "前端产物就绪（base=/ngx/，sx5h_basement_plant.glb=${GLB_LOCAL_BYTES} 字节）"

node "$IOT_ROOT/tools/probe/verify-build-artifacts.mjs" \
  --jar "$IOT_ROOT/guard-server/target/guard-server-4.4.0.jar" \
  --expect encrypted
ok "后端 RELEASE=1 加密胖包校验通过（197/197 .class 均为密文）"

# ── 2. 同步 public 静态目录（GLB / 字典 / 2D 工艺种子 / 模板包） ───
step "2/5 增量同步静态模型、分级新鲜度字典与 2D 工艺种子至腾讯云"
(
  cd "$NGX_ROOT"
  GUARD_SSH_KEY="$SSH_KEY" GUARD_SSH_TARGET="$SSH_TARGET" node scripts/sync-static-assets.mjs --apply
)
ok "静态目录 public/ 已同步并完成远端 SHA-256 校验"

# ── 3. 发布 /ngx/ + 同步加密胖包 + 免口令自动解锁重启 energy-server ──
step "3/5 发布 /ngx/ 静态站、增量同步后端密文包并免口令自动重启 energy-server"
(
  cd "$IOT_ROOT"
  HOST_IP="$HOST_IP" SSH_KEY="$SSH_KEY" NO_PASSPHRASE=1 NGX_ROOT="$NGX_ROOT" \
    bash tools/cloud-deploy/deploy-p0-p1.sh --skip-build
)
ok "energy-server 已免口令解锁至 healthy 且 /ngx/ 预压缩静态站已就绪"

# ── 4. 校准场景拓扑、网关重定向与五院院领导 6 张专属卡片 ──────────
step "4/5 校准五院实景模型、下钻跳转与「医院领导经营与后勤保障视角」微件"
CLOUD_BASE="https://${PRIMARY_DOMAIN}"
if ! curl -sk --max-time 6 -o /dev/null "${CLOUD_BASE}/healthz" 2>/dev/null; then
  CLOUD_BASE="https://${HOST_IP}"
fi

(
  cd "$NGX_ROOT"
  TB_BASE="$CLOUD_BASE" GUARD_SSH_KEY="$SSH_KEY" GUARD_SSH_TARGET="$SSH_TARGET" \
    NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/cutover-cloud-ngx.mjs --apply
  TB_BASE="$CLOUD_BASE" \
    NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/migrate-scene-widgets.mjs --apply
)
ok "五院全院区总览（院领导只读 6 卡）与 10号楼地下机房（值班视角）微件已同步入库"

# ── 5. 执行上线后全链路 curl 冒烟验收 ─────────────────────────────
step "5/5 运行上线后 14 项自动化冒烟验收并输出 JSON 报告"
TB_BASE="$CLOUD_BASE" bash "$NGX_ROOT/scripts/smoke-check-sx5h-v2.sh"
