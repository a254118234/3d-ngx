#!/usr/bin/env bash
# 夜间 0-Token 确定性纯本地回归（G0–G3 + G5 + G6，含后端 guard-energy -am 单测）
# 原则：全程零硬编码密码、0 模型 Token 消耗；仅当非零失败时打印 agy -p 只读归因诊断命令（设置 NIGHTLY_AUTO_AGY=1 才会自动调用）。
#
# 用法：
#   bash scripts/acceptance/nightly.sh /Users/cuijinlong/Documents/workspace/3d-ngx [/Users/cuijinlong/Documents/workspace/iot-rule-engine/guard-server]
# 定时：launchd / cron 30 2 * * *
set -uo pipefail

REPO="${1:-/Users/cuijinlong/Documents/workspace/3d-ngx}"
GUARD_SERVER_DIR="${2:-/Users/cuijinlong/Documents/workspace/iot-rule-engine/guard-server}"
cd "$REPO" || exit 2

for p in \
  "$HOME/.nvm/versions/node/$(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | sort -V | tail -n 1)/bin" \
  "$HOME/.local/node/bin" \
  "$HOME/.local/bin" \
  "/opt/homebrew/bin" \
  "/usr/local/bin"; do
  [ -d "$p" ] && PATH="$p:$PATH"
done
export PATH

TS="$(date +%F)"
OUT_DIR="$REPO/reports/nightly-$TS"
mkdir -p "$OUT_DIR"
LOG="$OUT_DIR/run.log"
TRIAGE="$OUT_DIR/triage.json"

echo "[nightly] $(date '+%F %T') 开始 0-Token 回归，3d-ngx=$REPO，guard-server=$GUARD_SERVER_DIR" | tee "$LOG"

GATE_SCRIPT="$REPO/scripts/acceptance/run-gate.sh"
if [ ! -f "$GATE_SCRIPT" ]; then
  GATE_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/scripts/run-gate.sh"
fi

REPO="$REPO" GUARD_SERVER_DIR="$GUARD_SERVER_DIR" bash "$GATE_SCRIPT" nightly >> "$LOG" 2>&1
RC=$?

if [ $RC -eq 0 ]; then
  echo "[nightly] $(date '+%F %T') G0–G3 + G5 + G6（含 guard-energy -am）全部通过（0 Token 消耗），日志：$LOG" | tee -a "$LOG"
  exit 0
fi

DIAG_PROMPT="请只读分析 $LOG 末尾 120 行失败日志，不要修改任何代码，输出 JSON：{failedGates, rootCauses, classification(product|test|env|data), minimalReproCommands}"
echo "[nightly] $(date '+%F %T') 回归失败（rc=$RC）。0-Token 模式仅打印诊断命令如下：" | tee -a "$LOG"
echo "  tail -n 120 \"$LOG\" | agy -p \"$DIAG_PROMPT\" --output-format json > \"$TRIAGE\"" | tee -a "$LOG"

if [ "${NIGHTLY_AUTO_AGY:-0}" = "1" ] && command -v agy >/dev/null 2>&1; then
  TAIL_LOG="$(tail -n 120 "$LOG")"
  agy -p "$DIAG_PROMPT\n\n$TAIL_LOG" \
    --output-format json > "$TRIAGE" 2> "$OUT_DIR/triage.err.log" || true
  echo "[nightly] 归因摘要已写入：$TRIAGE" | tee -a "$LOG"
fi

exit $RC
