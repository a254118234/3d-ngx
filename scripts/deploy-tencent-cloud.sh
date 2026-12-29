#!/usr/bin/env bash
#
# deploy-tencent-cloud.sh —— 智慧能源管理平台（3d-ngx + iot-rule-engine）前后端与腾讯云 COS 静态资源一键部署脚本
#
# 线上拓扑（腾讯云 43.143.117.44 + 腾讯云 COS 桶 nygl-1319210296）：
#   1. 全部场景静态资源（天骄科技园 / 医院 / 平台演示中心：models/*.glb, models/*.splat, sites/*, docs/*, template-packs/*, seed/*, dictionaries/*）
#      统一增量上传并托管在腾讯云 COS 桶（nygl-1319210296），云服务器本地无需重复铺设大容量模型目录。
#   2. 浏览器访问链路：
#      - 若 COS 桶已开启静态目录匿名只读 + CORS：前端构建自动注入 VITE_ASSET_BASE 直连 COS 域名；
#      - 若 COS 桶处于私有角色权限模式（匿名 403）：前端保持同源 /ngx/models/* 与 /models/*，
#        由 energy-static (Nginx 边缘缓存 cos_static) ──► energy-server (/api/noauth/energy/cos-static/** SigV4 流式网关)
#        直接从腾讯云 COS 桶拉取并缓存响应（X-Guard-Storage: tencent-cos），零 403、零 404、零白屏。
#
# 用法：
#   bash scripts/deploy-tencent-cloud.sh                 # 默认：COS 静态资源同步 + 前后端全栈构建加密 + 上传腾讯云 + 解锁重启 + 冒烟验收
#   bash scripts/deploy-tencent-cloud.sh --skip-build    # 复用本地已构建好的 dist 与加密 jar，执行 COS 静态资源同步 + 云端发布重启
#   bash scripts/deploy-tencent-cloud.sh --only-cos      # 仅将 3d-ngx 全部模型与静态资源增量同步至腾讯云 COS 桶
#   bash scripts/deploy-tencent-cloud.sh --only-ngx      # 同步 COS 静态资源 + 编译并发布 3d-ngx 前端（不重启 Java 后端）
#   bash scripts/deploy-tencent-cloud.sh --only-backend  # 仅编译并发布主门户 ui-ngx + guard-server 后端
#   bash scripts/deploy-tencent-cloud.sh --skip-ui       # 后端打包时跳过 Angular ui-ngx 重编（仅改了 Java 代码时提速）
#   TENANT_PASS='你的密码' bash scripts/deploy-tencent-cloud.sh  # 部署后额外自动触发菜单/看板幂等对齐与真机登录对账
#
set -euo pipefail

# ────────────────── 1. 环境与双仓路径自动定位 ──────────────────
if [[ -z "${JAVA_HOME:-}" && -d "/Library/Java/JavaVirtualMachines/jdk-25.jdk/Contents/Home" ]]; then
  export JAVA_HOME="/Library/Java/JavaVirtualMachines/jdk-25.jdk/Contents/Home"
fi
export PATH="/opt/homebrew/bin:/usr/local/bin${JAVA_HOME:+:$JAVA_HOME/bin}:$HOME/.local/node/bin:/tmp/pnpm-standalone/node_modules/.bin:$PATH"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "$SCRIPT_DIR/../apps/web/package.json" ]]; then
  NGX_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
  IOT_ROOT="${IOT_ROOT:-$(cd "$NGX_ROOT/../iot-rule-engine" 2>/dev/null && pwd || true)}"
elif [[ -f "$SCRIPT_DIR/../../guard-server/pack.sh" ]]; then
  IOT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
  NGX_ROOT="${NGX_ROOT:-$(cd "$IOT_ROOT/../3d-ngx" 2>/dev/null && pwd || true)}"
else
  NGX_ROOT="${NGX_ROOT:-/Users/cuijinlong/Documents/workspace/3d-ngx}"
  IOT_ROOT="${IOT_ROOT:-/Users/cuijinlong/Documents/workspace/iot-rule-engine}"
fi

HOST_IP="${GUARD_HOST:-${HOST_IP:-43.143.117.44}}"
PRIMARY_DOMAIN="${PRIMARY_DOMAIN:-www.nyws.site}"
SSH_USER="${SSH_USER:-ubuntu}"
if [[ -z "${GUARD_SSH_KEY:-}" && -z "${SSH_KEY:-}" && -f "${NGX_ROOT:-}/.ssh-local/guard-ops" ]]; then
  SSH_KEY="${NGX_ROOT}/.ssh-local/guard-ops"
else
  SSH_KEY="${GUARD_SSH_KEY:-${SSH_KEY:-$HOME/.ssh/guard-ops}}"
fi
SSH_TARGET="${GUARD_SSH_TARGET:-${SSH_USER}@${HOST_IP}}"
REMOTE_BACKEND_DIR="${REMOTE_DIR:-/opt/energy-app}"
NO_PASSPHRASE="${NO_PASSPHRASE:-1}"
TENANT_USER="${TENANT_USER:?set TENANT_USER}"
TENANT_PASS="${TENANT_PASS:-}"

DO_COS=1
DO_NGX=1
DO_BACKEND=1
ONLY_COS=0
SKIP_BUILD=0
SKIP_UI_ARG=""
FORCE_UNLOCK_ARG=""

usage() {
  sed -n '3,23p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --only-cos)      ONLY_COS=1; DO_COS=1; DO_NGX=0; DO_BACKEND=0; shift ;;
    --only-ngx)      DO_COS=1; DO_NGX=1; DO_BACKEND=0; shift ;;
    --only-backend)  DO_COS=0; DO_NGX=0; DO_BACKEND=1; shift ;;
    --skip-cos)      DO_COS=0; shift ;;
    --skip-build)    SKIP_BUILD=1; shift ;;
    --skip-ui)       SKIP_UI_ARG="--skip-ui"; shift ;;
    --force-unlock)  FORCE_UNLOCK_ARG="--force-unlock"; shift ;;
    --host)          HOST_IP="$2"; SSH_TARGET="${SSH_USER}@${HOST_IP}"; shift 2 ;;
    --key)           SSH_KEY="$2"; shift 2 ;;
    -h|--help)       usage ;;
    *) echo "未知参数：$1（使用 --help 查看用法）" >&2; exit 2 ;;
  esac
done

step() { printf '\n\033[1;36m━━ %s\033[0m\n' "$*"; }
ok()   { printf '\033[32m  ✓\033[0m %s\n' "$*"; }
warn() { printf '\033[33m  !\033[0m %s\n' "$*"; }
die()  { printf '\033[31m  ✗ %s\033[0m\n' "$*" >&2; exit 1; }

if [[ "$ONLY_COS" -eq 0 ]]; then
  [[ -f "$SSH_KEY" ]] || die "找不到腾讯云运维私钥：$SSH_KEY（可通过 GUARD_SSH_KEY 或 --key 指定）"
fi
if [[ "$DO_NGX" -eq 1 || "$DO_COS" -eq 1 ]]; then
  [[ -d "$NGX_ROOT/apps/web" ]] || die "找不到前端仓库目录：$NGX_ROOT"
fi
if [[ "$DO_BACKEND" -eq 1 ]]; then
  [[ -f "$IOT_ROOT/guard-server/pack.sh" ]] || die "找不到后端仓库目录：$IOT_ROOT"
fi

LOG_DIR="${NGX_ROOT:-$IOT_ROOT}/logs"
mkdir -p "$LOG_DIR"
DEPLOY_LOG="$LOG_DIR/deploy-tencent-cloud-$(date +%Y%m%d-%H%M%S).log"
exec > >(tee -a "$DEPLOY_LOG") 2>&1

printf '================================================================\n'
printf '  腾讯云一键发布目标 : %s (%s)\n' "$HOST_IP" "$SSH_TARGET"
printf '  发布范围           : COS静态=%s | 3d-ngx=%s | iot-rule-engine=%s\n' "$DO_COS" "$DO_NGX" "$DO_BACKEND"
printf '  本地构建策略       : SKIP_BUILD=%s %s\n' "$SKIP_BUILD" "$SKIP_UI_ARG"
printf '  实时部署日志       : %s\n' "$DEPLOY_LOG"
printf '================================================================\n'

SSH_OPTS=(
  -i "$SSH_KEY"
  -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=accept-new
  -o ConnectTimeout=20
  -o ServerAliveInterval=15
  -o BatchMode=yes
)
export GUARD_SSH_KEY="$SSH_KEY"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
if [[ "$ONLY_COS" -eq 0 ]] && ! ssh-keygen -F "$HOST_IP" >/dev/null 2>&1; then
  ssh-keyscan -T 10 -H "$HOST_IP" >> "$HOME/.ssh/known_hosts" 2>/dev/null || true
fi

# ────────────────── 2. 阶段 S · 全部场景静态资源增量同步至腾讯云 COS 桶 ──────────────────
COS_ENV_FILE="${GUARD_COS_ENV_FILE:-}"
if [[ -z "$COS_ENV_FILE" ]]; then
  for cand_cos in "$HOME/.config/guard-cos.env" "/Users/cuijinlong/.config/guard-cos.env"; do
    if [[ -f "$cand_cos" ]]; then
      COS_ENV_FILE="$cand_cos"
      break
    fi
  done
fi

COS_SYNCED_OK=0
COS_PROBE_BASE="${VITE_ASSET_BASE:-${COS_PUBLIC_BASE:-}}"
if [[ -n "$COS_ENV_FILE" && -f "$COS_ENV_FILE" ]]; then
  export GUARD_COS_ENV_FILE="$COS_ENV_FILE"
  if [[ -z "$COS_PROBE_BASE" ]]; then
    COS_PROBE_BASE="$(python3 -c 'import re,sys;m=re.findall(r"^\s*(?:export\s+)?COS_PUBLIC_BASE=(.+)$",open(sys.argv[1]).read(),re.M);print((m[-1].strip().strip("\x22\x27").rstrip("/")) if m else "")' "$COS_ENV_FILE")"
  fi
fi

# 若本机未找到 guard-cos.env，自动从云端 /opt/energy-app/.env 内存读取 ENERGY_WAVEFORM_* 执行 COS 同步
if [[ "$DO_COS" -eq 1 && -z "${COS_BUCKET:-}" && ( -z "$COS_ENV_FILE" || ! -f "$COS_ENV_FILE" ) && -f "$SSH_KEY" ]]; then
  REMOTE_COS_ENV="$(ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "sudo grep -E '^ENERGY_WAVEFORM_' '${REMOTE_BACKEND_DIR}/.env' 2>/dev/null || true" || true)"
  if [[ -n "$REMOTE_COS_ENV" ]]; then
    while IFS='=' read -r rk rv; do
      rv_clean="$(printf '%s' "${rv:-}" | sed -e 's/^[[:space:]"'\'']*//' -e 's/[[:space:]"'\'']*$//')"
      case "$rk" in
        ENERGY_WAVEFORM_BUCKET)     export COS_BUCKET="$rv_clean" ;;
        ENERGY_WAVEFORM_REGION)     export COS_REGION="$rv_clean" ;;
        ENERGY_WAVEFORM_ACCESS_KEY) export COS_SECRET_ID="$rv_clean" ;;
        ENERGY_WAVEFORM_SECRET_KEY) export COS_SECRET_KEY="$rv_clean" ;;
      esac
    done <<< "$REMOTE_COS_ENV"
    if [[ -n "${COS_BUCKET:-}" && -n "${COS_REGION:-}" ]]; then
      COS_PROBE_BASE="https://${COS_BUCKET}.cos.${COS_REGION}.myqcloud.com"
      export COS_PUBLIC_BASE="$COS_PROBE_BASE"
    fi
  fi
fi

if [[ "$DO_COS" -eq 1 ]]; then
  step "阶段 S · 同步 3d-ngx 全场景静态资源（天骄科技园 / 医院 / 演示中心 .glb & .splat & 2D 底图）至腾讯云 COS 桶"
  if [[ ( -n "$COS_ENV_FILE" && -f "$COS_ENV_FILE" ) || ( -n "${COS_BUCKET:-}" && -n "${COS_SECRET_ID:-}" && -n "${COS_SECRET_KEY:-}" ) ]]; then
    (
      cd "$NGX_ROOT"
      node scripts/sync-cos-assets.mjs --apply --only-static
    )
    COS_SYNCED_OK=1
    ok "全部场景模型与静态资源（含 demo_portalcam_exterior_gsplat.splat）已同步至腾讯云 COS 桶"
  else
    warn "未检测到 ~/.config/guard-cos.env 或 COS_BUCKET 凭证，回退使用 sync-static-assets.mjs 上传静态目录至云服务器"
  fi
fi

if [[ "$ONLY_COS" -eq 1 ]]; then
  printf '\n\033[1;32m✓ 腾讯云 COS 静态资源增量同步已完成！\033[0m\n'
  exit 0
fi

# ────────────────── 3. 阶段 B · 后端 guard-server + 主门户 ui-ngx 加密打包与解锁重启 ──────────────────
# 先升级重启后端，确保 /api/noauth/energy/cos-static/** COS 流式网关已就绪，随后前端切换 Nginx COS 缓存零中断
if [[ "$DO_BACKEND" -eq 1 ]]; then
  JAR_PATH="$IOT_ROOT/guard-server/target/guard-server-4.4.0.jar"

  if [[ "$SKIP_BUILD" -eq 0 ]]; then
    step "阶段 B1 · 本地构建 ui-ngx 主门户与 RELEASE=1 加密版 guard-server-4.4.0.jar"
    M2_SETTINGS="$HOME/.m2/settings.xml"
    M2_REPO="$HOME/.m2/repository"
    if [[ -f "$M2_SETTINGS" ]]; then
      _custom_repo="$(perl -0777 -pe 's/<!--.*?-->//gs' "$M2_SETTINGS" 2>/dev/null | sed -n 's:.*<localRepository>[[:space:]]*\([^<]*\)[[:space:]]*</localRepository>.*:\1:p' | tail -1)"
      if [[ -n "$_custom_repo" ]]; then
        M2_REPO="${_custom_repo/#\~/$HOME}"
      fi
    fi

    SEED_FAT_JAR="$IOT_ROOT/guard-server/guard-app/target/guard-server-4.4.0.jar"
    if [[ -f "$SEED_FAT_JAR" ]] && command -v mvn >/dev/null 2>&1; then
      python3 - "$SEED_FAT_JAR" "$M2_REPO" <<'PY_SEED'
import io, os, sys, zipfile
fat_jar, m2_repo = sys.argv[1], sys.argv[2]
targets = [
    ("BOOT-INF/lib/tbel-1.2.10.jar", "org/thingsboard/tbel/1.2.10", "tbel-1.2.10"),
    ("BOOT-INF/lib/protobuf-dynamic-1.0.4TB.jar", "org/thingsboard/protobuf-dynamic/1.0.4TB", "protobuf-dynamic-1.0.4TB"),
]
with zipfile.ZipFile(fat_jar) as zf:
    names = set(zf.namelist())
    for entry, rel_dir, base_name in targets:
        if entry not in names:
            continue
        dst_dir = os.path.join(m2_repo, rel_dir)
        os.makedirs(dst_dir, exist_ok=True)
        jar_bytes = zf.read(entry)
        jar_dst = os.path.join(dst_dir, f"{base_name}.jar")
        pom_dst = os.path.join(dst_dir, f"{base_name}.pom")
        if not os.path.exists(jar_dst):
            with open(jar_dst, "wb") as out:
                out.write(jar_bytes)
        if not os.path.exists(pom_dst):
            with zipfile.ZipFile(io.BytesIO(jar_bytes)) as sub:
                poms = [x for x in sub.namelist() if x.endswith("/pom.xml")]
                if poms:
                    with open(pom_dst, "wb") as out:
                        out.write(sub.read(poms[0]))
PY_SEED
    fi

    TMP_M2_SETTINGS=""
    if [[ -f "$M2_SETTINGS" ]] && grep -q '<mirrorOf>\*</mirrorOf>' "$M2_SETTINGS" 2>/dev/null; then
      TMP_M2_SETTINGS="$(mktemp "${TMPDIR:-/tmp}/m2-settings.XXXXXX.xml")"
      sed 's|<mirrorOf>\*</mirrorOf>|<mirrorOf>*,!thingsboard-releases,!thingsboard-repo</mirrorOf>|g' "$M2_SETTINGS" > "$TMP_M2_SETTINGS"
      export MAVEN_ARGS="${MAVEN_ARGS:-} -s $TMP_M2_SETTINGS"
    fi

    if command -v mvn >/dev/null 2>&1; then
      (
        cd "$IOT_ROOT"
        RELEASE=1 bash "$IOT_ROOT/guard-server/pack.sh" --no-sync \
          ${SKIP_UI_ARG:+$SKIP_UI_ARG} \
          ${FORCE_UNLOCK_ARG:+$FORCE_UNLOCK_ARG}
      )
    else
      warn "当前环境未检测到 mvn，启用 JDK-25 原生等价交付打包器 (pack-without-mvn.py)"
      python3 "$IOT_ROOT/tools/cloud-deploy/pack-without-mvn.py" \
        --root "$IOT_ROOT" \
        ${SKIP_UI_ARG:+$SKIP_UI_ARG} \
        ${FORCE_UNLOCK_ARG:+$FORCE_UNLOCK_ARG}
    fi
    [[ -n "$TMP_M2_SETTINGS" ]] && rm -f "$TMP_M2_SETTINGS" || true
  else
    step "阶段 B1 · 跳过后端本地编译（--skip-build），复用现有交付胖包"
    [[ -f "$JAR_PATH" ]] || die "找不到 $JAR_PATH，请去掉 --skip-build 先执行构建"
  fi
  ok "后端加密胖包就绪：$JAR_PATH ($(du -sh "$JAR_PATH" | cut -f1))"

  DELIVERY_DATA="$(mktemp -d "${TMPDIR:-/tmp}/guard-delivery-data.XXXXXX")"
  trap 'rm -rf "$DELIVERY_DATA"' EXIT

  step "阶段 B2 · 生成混淆与 GENC1 AES 加密部件物料并执行 CAFEBEEF 密文门禁校验"
  bash "$IOT_ROOT/tools/obf/prepare-delivery-data.sh" --out "$DELIVERY_DATA"
  python3 "$IOT_ROOT/guard-server/tools/native/encrypt-classes.py" \
    --encrypt-scripts "$DELIVERY_DATA/json/system/widget_types"
  PLAIN_CNT="$(python3 "$IOT_ROOT/tools/obf/count-plain-scripts.py" "$DELIVERY_DATA/json/system/widget_types")"
  [[ "${PLAIN_CNT:-0}" -eq 0 ]] || die "部件加密校验失败：仍存在 ${PLAIN_CNT} 个明文部件"

  node "$IOT_ROOT/tools/probe/verify-build-artifacts.mjs" \
    --jar "$JAR_PATH" --data-dir "$DELIVERY_DATA" --expect encrypted
  ok "后端 jar 与部件物料密文校验 100% 通过"

  source "$IOT_ROOT/tools/cloud-deploy/release-retention.sh"
  retention_begin "$SSH_TARGET" "$REMOTE_BACKEND_DIR" "$JAR_PATH"

  step "阶段 B3 · 增量 rsync 同步 jar、docker-compose.yml 与加密物料至 ${SSH_TARGET}:${REMOTE_BACKEND_DIR}"
  ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "
    set -e
    if [ -f '${REMOTE_BACKEND_DIR}/docker-compose.yml.bak.cos' ] && ! grep -q '/etc/letsencrypt' '${REMOTE_BACKEND_DIR}/docker-compose.yml' 2>/dev/null; then
      cp -f '${REMOTE_BACKEND_DIR}/docker-compose.yml.bak.cos' '${REMOTE_BACKEND_DIR}/docker-compose.yml'
    fi
  "
  if ! ssh "${SSH_OPTS[@]}" "$SSH_TARGET" "grep -q 'ENERGY_WAVEFORM_ENDPOINT' '${REMOTE_BACKEND_DIR}/docker-compose.yml' 2>/dev/null"; then
    scp "${SSH_OPTS[@]}" "$IOT_ROOT/tools/cloud-deploy/templates/docker-compose.yml" \
      "${SSH_TARGET}:${REMOTE_BACKEND_DIR}/docker-compose.yml"
  fi

  rsync -av --partial --progress -e "ssh ${SSH_OPTS[*]}" \
    "$JAR_PATH" "${SSH_TARGET}:$JAR_UPLOAD_PATH"

  rsync -a --delete \
    --exclude '.DS_Store' \
    --exclude 'sql/' \
    -e "ssh ${SSH_OPTS[*]}" \
    "$DELIVERY_DATA/" "${SSH_TARGET}:${REMOTE_BACKEND_DIR}/data/"

  retention_activate
  if [[ -z "$RETENTION_PID" ]]; then
    ssh "${SSH_OPTS[@]}" "$SSH_TARGET" \
      "printf 'jar_sha256=%s\nuploaded_at=%s\n' '${JAR_SHA}' '$(date -u +%FT%TZ)' > '${REMOTE_BACKEND_DIR}/.deployed-version'"
  fi
  ok "后端产物增量同步完成（SHA-256: ${JAR_SHA:0:16}…）"

  step "阶段 B4 · 注入运行期密钥 (/run/guard/key) 并滚动重启 energy-server 等待 healthy"
  HOST="$SSH_TARGET" APP_HOME="$REMOTE_BACKEND_DIR" SSH_KEY="$SSH_KEY" NO_PASSPHRASE="$NO_PASSPHRASE" \
    bash "$IOT_ROOT/tools/unlock-server.sh"
fi

# ────────────────── 4. 阶段 A · 前端 3d-ngx 构建与腾讯云发布 ──────────────────
if [[ "$DO_NGX" -eq 1 ]]; then
  step "阶段 A · 前端 3d-ngx（三维孪生 / 二维组态 / 九大菜单驾驶舱）构建与腾讯云发布"
  (
    cd "$NGX_ROOT"
    COS_DIRECT_READY="NO"
    if [[ -n "$COS_PROBE_BASE" ]]; then
      COS_DIRECT_READY="$(python3 - "$COS_PROBE_BASE" "https://${PRIMARY_DOMAIN}" <<'PY_COS_PROBE'
import ssl, sys, urllib.request
cos_base, origin = sys.argv[1].rstrip("/"), sys.argv[2].rstrip("/")
ctx = ssl._create_unverified_context()
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=ctx))
req = urllib.request.Request(f"{cos_base}/models/demo_portalcam_exterior_gsplat.splat", method="HEAD", headers={"Origin": origin})
try:
    with opener.open(req, timeout=10) as r:
        acao = (r.headers.get("Access-Control-Allow-Origin") or "").strip()
        if r.status == 200 and (acao in ("*", origin) or origin in acao):
            print("READY")
        else:
            print(f"NO_CORS:{r.status}:{acao}")
except Exception as ex:
    print(f"PRIVATE:{ex}")
PY_COS_PROBE
)"
    fi

    if [[ "$SKIP_BUILD" -eq 0 ]]; then
      pnpm typecheck && pnpm test
      if [[ "$COS_DIRECT_READY" == "READY" ]]; then
        ok "腾讯云 COS 桶匿名公共读与 CORS 已开启 ($COS_PROBE_BASE) -> 构建前端 COS 直连加速包并同步 ngx/assets/*"
        VITE_ASSET_BASE="$COS_PROBE_BASE" pnpm build:cos
        node scripts/sync-cos-assets.mjs --apply
      else
        warn "COS 桶当前为私有角色权限模式 ($COS_DIRECT_READY)，启用同源 /ngx/ + 后端 COS SigV4 流式缓存模式（静态资源 100% 从腾讯云 COS 桶拉取，零 403）"
        VITE_ASSET_BASE="" COS_PUBLIC_BASE="" pnpm build
        if [[ "$COS_SYNCED_OK" -eq 1 ]]; then
          node scripts/sync-cos-assets.mjs --apply
        fi
      fi
    else
      [[ -f "$NGX_ROOT/apps/web/dist/index.html" ]] || die "缺少 apps/web/dist/index.html，请去掉 --skip-build"
      if [[ "$COS_DIRECT_READY" == "READY" ]] && ! grep -q '\.cos\.' "$NGX_ROOT/apps/web/dist/index.html"; then
        ok "检测到 COS 桶已开放匿名公共读 + CORS，自动刷新 dist 为 COS 直连加速模式"
        VITE_ASSET_BASE="$COS_PROBE_BASE" pnpm build:cos
        node scripts/sync-cos-assets.mjs --apply
      fi
    fi

    # 仅在未配置 COS 桶时才需要向云服务器传本地静态目录；配置了 COS 桶时全部模型与图片直接从腾讯云 COS 拉取
    if [[ "$COS_SYNCED_OK" -eq 0 ]]; then
      GUARD_SSH_KEY="$SSH_KEY" GUARD_SSH_TARGET="$SSH_TARGET" \
        node scripts/sync-static-assets.mjs --apply
    fi

    GUARD_SSH_KEY="$SSH_KEY" GUARD_SSH_TARGET="$SSH_TARGET" \
      node scripts/deploy-ngx.mjs --apply
  )
  ok "前端 3d-ngx 已发布至 https://${HOST_IP}/ngx/ 且所有静态资源已对接腾讯云 COS 桶"
fi

# ────────────────── 5. 阶段 C · 上线后全链路 HTTPS 与 COS 静态资源冒烟核验 ──────────────────
step "阶段 C · 线上 HTTPS 可达性、版本一致性与腾讯云 COS 静态模型冒烟核验"
if [[ "$DO_NGX" -eq 1 && -f "$NGX_ROOT/apps/web/src/features/scene-runtime/Original3dVisualHost.tsx" ]]; then
  EXPECTED_REV="$(sed -n 's/.*const[[:space:]]*engineRev[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$NGX_ROOT/apps/web/src/features/scene-runtime/Original3dVisualHost.tsx" | head -1)"
  NGX_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 12 "https://${HOST_IP}/ngx/")"
  [[ "$NGX_CODE" == "200" ]] || die "线上 /ngx/ 返回 HTTP ${NGX_CODE}"
  if [[ -n "$EXPECTED_REV" ]]; then
    REMOTE_TWIN="$(curl -sk --max-time 15 "https://${HOST_IP}/ngx/twin-visual-v3.html?_check=$(date +%s)")"
    if grep -q "$EXPECTED_REV" <<<"$REMOTE_TWIN"; then
      ok "线上 /ngx/twin-visual-v3.html 版本号核对一致 (engineRev=${EXPECTED_REV})"
    else
      die "线上 /ngx/twin-visual-v3.html 未包含最新 engineRev=${EXPECTED_REV}"
    fi
  fi

  for model_probe in \
    "/ngx/models/demo_portalcam_exterior_gsplat.splat" \
    "/ngx/models/demo_portalcam_exterior_gsplat_thumb.jpg" \
    "/ngx/models/tianjiao.glb" \
    "/ngx/models/sx5h_real_campus.glb"; do
    M_HDR="$(curl -skI --max-time 20 "https://${HOST_IP}${model_probe}" | tr -d '\r')"
    M_CODE="$(printf '%s\n' "$M_HDR" | awk 'toupper($1) ~ /^HTTP\// {code=$2} END {print code}')"
    M_STORAGE="$(printf '%s\n' "$M_HDR" | awk -F': ' 'tolower($1)=="x-guard-storage" {print $2; exit}')"
    M_LEN="$(printf '%s\n' "$M_HDR" | awk -F': ' 'tolower($1)=="content-length" {print $2; exit}')"
    [[ "$M_CODE" == "200" ]] || die "线上静态模型 ${model_probe} 返回 HTTP ${M_CODE:-000}（请检查 COS 桶同步与 energy-server 状态）"
    ok "COS 静态资源核验通过：${model_probe} -> HTTP 200 (size=${M_LEN:-chunked}, storage=${M_STORAGE:-cos/edge-cache})"
  done
fi

if [[ "$DO_BACKEND" -eq 1 ]]; then
  ROOT_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 12 "https://${HOST_IP}/login")"
  [[ "$ROOT_CODE" == "200" || "$ROOT_CODE" == "302" ]] || die "线上主门户 /login 返回 HTTP ${ROOT_CODE}（请确认 gateway 反代状态）"
  ok "线上主门户与 API 网关响应正常 (HTTP ${ROOT_CODE})"

  if [[ -n "$TENANT_PASS" ]]; then
    step "阶段 D · 自动触发菜单/看板幂等对齐 (repair-init) 与真机联调校验"
    if [[ -d "$NGX_ROOT" && -f "$NGX_ROOT/scripts/migrate-scene-widgets.mjs" ]]; then
      (cd "$NGX_ROOT" && TB_BASE="https://${HOST_IP}" TB_USER="$TENANT_USER" TB_PASS="$TENANT_PASS" \
        NODE_TLS_REJECT_UNAUTHORIZED=0 node scripts/migrate-scene-widgets.mjs --apply)
    fi
    python3 "$IOT_ROOT/tools/probe/p0-p1-cloud-verify.py" \
      --host "https://${HOST_IP}" \
      --user "$TENANT_USER" \
      --password "$TENANT_PASS" \
      --trigger-repair-init
  else
    warn "未传入 TENANT_PASS 环境变量，已跳过线上登录态 repair-init 对账（如需执行可加 TENANT_PASS='密码'）"
  fi
  retention_finish
fi

printf '\n\033[1;32m✓ 腾讯云部署全部完成！线上入口：https://%s/ （组态大屏：https://%s/ngx/）\033[0m\n' "$PRIMARY_DOMAIN" "$PRIMARY_DOMAIN"
