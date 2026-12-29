#!/usr/bin/env bash
# 3d-ngx & guard-server 验收门禁执行器（G0–G8，零假绿校准版）
# 用法：
#   REPO=/Users/cuijinlong/Documents/workspace/3d-ngx bash scripts/acceptance/run-gate.sh G0
#   bash scripts/acceptance/run-gate.sh G7
#   bash scripts/acceptance/run-gate.sh all
#   bash scripts/acceptance/run-gate.sh nightly
# 环境变量：
#   REPO=...               3d-ngx 仓库根目录（默认 pwd）
#   GUARD_SERVER_DIR=...   guard-server 根目录（自动探测兄弟目录 ../iot-rule-engine/guard-server）
#   ALLOW_DIRTY=1          仅本地 WIP 调试放行脏工作树（正式放行不得使用，报告标记 gitDirty=true）
#   ALLOW_OFFLINE_G7=1     仅前端未启动时降级只验 G7 的 P4 包体（正式完整 G7 放行不得使用）
#   UPDATE_BASELINE=1      强制刷新 reports/baseline/baseline.json
#   SKIP_BUILD=1           跳过 G0 构建（仅本地快速循环，正式放行不得使用）
#   BASE_URL=...           G4/G7 浏览器目标地址（G8 默认 https://43.143.117.44，禁止本地 fallback）
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${REPO:-$(pwd)}"
REPO="$(cd "$REPO" && pwd)"
cd "$REPO" || { echo "无法进入仓库目录: $REPO"; exit 2; }

if [ -z "${GUARD_SERVER_DIR:-}" ]; then
  if [ -d "$REPO/../iot-rule-engine/guard-server" ]; then
    GUARD_SERVER_DIR="$(cd "$REPO/../iot-rule-engine/guard-server" && pwd)"
  fi
fi

GATE="${1:-all}"
TS="$(date +%Y%m%d-%H%M%S)"
OUT="$REPO/reports/$GATE-$TS"
FAILED=0
GIT_DIRTY="false"
START_EPOCH_MS="$(python3 -c 'import time; print(int(time.time()*1000))')"

mkdir -p "$OUT" "$REPO/reports/baseline"
: > "$OUT/steps.txt"

# 探测本机 Node / pnpm / agy / mvn 路径（兼容 nvm、Homebrew、~/.local/bin）
for p in \
  "$HOME/.nvm/versions/node/$(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | sort -V | tail -n 1)/bin" \
  "$HOME/.local/node/bin" \
  "$HOME/.local/bin" \
  "/opt/homebrew/bin" \
  "/usr/local/bin"; do
  [ -d "$p" ] && PATH="$p:$PATH"
done
export PATH

C_OK=$'\033[32m'; C_NO=$'\033[31m'; C_IN=$'\033[36m'; C_WN=$'\033[33m'; C_0=$'\033[0m'

log()  { printf '%s[%s]%s %s\n' "$C_IN" "$(date +%H:%M:%S)" "$C_0" "$*"; }
warn() { printf '%s  WARN%s %s\n' "$C_WN" "$C_0" "$*"; }
ok()   { printf '%s  PASS%s %s\n' "$C_OK" "$C_0" "$1"; echo "PASS|$1" >> "$OUT/steps.txt"; }
no()   { printf '%s  FAIL%s %s\n' "$C_NO" "$C_0" "$1"; echo "FAIL|$1" >> "$OUT/steps.txt"; FAILED=1; }

step() { # step <label> <cmd...>
  local label="$1"; shift
  log "$label"
  if "$@" > "$OUT/$label.log" 2>&1; then
    ok "$label"
  else
    no "$label"
    tail -30 "$OUT/$label.log"
  fi
}

# 统一命令封装：有 pnpm 用 pnpm，无 pnpm 时直调本地 workspace bin（零 corepack/网络依赖）
run_hmi_core_types() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm --filter @idt/hmi-core build:types
  else
    (cd "$REPO/packages/hmi-core" && "$REPO/apps/web/node_modules/.bin/tsc" -p tsconfig.json)
  fi
}

run_web_build() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm --filter @idt/web build
  else
    (cd "$REPO/apps/web" && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build)
  fi
}

run_web_vitest() {
  if command -v pnpm >/dev/null 2>&1; then
    pnpm --filter @idt/web exec vitest "$@"
  else
    (cd "$REPO/apps/web" && ./node_modules/.bin/vitest "$@")
  fi
}

find_gen_fixtures() {
  if [ -f "$REPO/scripts/acceptance/gen-fixtures.mjs" ]; then
    echo "$REPO/scripts/acceptance/gen-fixtures.mjs"
  elif [ -f "$SCRIPT_DIR/gen-fixtures.mjs" ]; then
    echo "$SCRIPT_DIR/gen-fixtures.mjs"
  else
    echo ""
  fi
}

require() {
  command -v node >/dev/null 2>&1 || { no "node-not-found"; exit 2; }
  [ -d "$REPO/apps/web" ] || { no "repo-not-found:$REPO"; exit 2; }
  [ -x "$REPO/apps/web/node_modules/.bin/vitest" ] || command -v pnpm >/dev/null 2>&1 || {
    no "vitest-and-pnpm-not-found"; exit 2;
  }
}

# ---------------- 门禁定义 -----------------------------
gate_g0() {
  log "G0 基线冻结 → $OUT"

  local dirty_list
  dirty_list="$(git status --porcelain=v1)"
  if [ -z "$dirty_list" ]; then
    ok "git-clean"
  else
    GIT_DIRTY="true"
    printf '%s\n' "$dirty_list" > "$OUT/git-clean.log"
    if [ "${ALLOW_DIRTY:-0}" = "1" ]; then
      warn "git-clean: 工作树含 $(printf '%s\n' "$dirty_list" | wc -l | tr -d ' ') 个未提交项（ALLOW_DIRTY=1 仅限本地调试，禁止用于正式放行）"
      ok "git-clean-wip-override"
    else
      no "git-clean"
      echo "工作树不干净（共 $(printf '%s\n' "$dirty_list" | wc -l | tr -d ' ') 项），正式门禁需先提交或 stash；本地调试可传 ALLOW_DIRTY=1"
    fi
  fi

  local build_start_ms build_ms=0
  build_start_ms="$(python3 -c 'import time; print(int(time.time()*1000))')"
  if [ "${SKIP_BUILD:-0}" != "1" ]; then
    step hmi-core-types run_hmi_core_types
    step web-build      run_web_build
    build_ms=$(( $(python3 -c 'import time; print(int(time.time()*1000))') - build_start_ms ))
  else
    warn "SKIP_BUILD=1：跳过构建（仅限本地循环，不用于放行证据）"
  fi

  step twin-sha   shasum -a 256 apps/web/public/twin-visual-v3.html apps/web/public/twin-api-bridge-v3.js
  step engine-rev grep -n "engineRev" apps/web/src/features/scene-runtime/Original3dVisualHost.tsx

  # 冗余镜像 twin-engine.html / twin-api-bridge.js 已清理，单一真相源为 twin-visual-v3.html + twin-api-bridge-v3.js
  if [ -f "apps/web/public/twin-visual-v3.html" ] \
     && [ -f "apps/web/public/twin-api-bridge-v3.js" ] \
     && [ ! -e "apps/web/public/twin-engine.html" ] \
     && [ ! -e "apps/web/public/twin-api-bridge.js" ]; then
    ok "twin-single-source"
  else
    no "twin-single-source"
    echo "twin-visual-v3.html 单一真相源校验失败（存在冗余镜像或主文件缺失）"
  fi

  # 跑一次 JSON 全量清单以冻结真实基线（仅基线不存在或显式 UPDATE_BASELINE=1 时落盘）
  local baseline_file="$REPO/reports/baseline/baseline.json"
  if [ ! -f "$baseline_file" ] || [ "${UPDATE_BASELINE:-0}" = "1" ]; then
    step baseline-vitest run_web_vitest run --reporter=json --outputFile="$OUT/vitest.json"
    if [ -f "$OUT/vitest.json" ]; then
      python3 - "$REPO" "$OUT" "$baseline_file" "$build_ms" "$GIT_DIRTY" <<'PY'
import json, os, re, subprocess, sys
repo, out, dest, build_ms, git_dirty = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5] == "true"
v = json.load(open(os.path.join(out, "vitest.json"), encoding="utf-8"))
commit = subprocess.check_output(["git", "-C", repo, "rev-parse", "--short", "HEAD"], text=True).strip()
branch = subprocess.check_output(["git", "-C", repo, "rev-parse", "--abbrev-ref", "HEAD"], text=True).strip()
sha_lines = [l.split()[0] for l in open(os.path.join(out, "twin-sha.log"), encoding="utf-8") if l.strip()]
rev_text = open(os.path.join(out, "engine-rev.log"), encoding="utf-8").read()
m = re.search(r'engineRev\s*=\s*["\']([^"\']+)["\']', rev_text)
engine_rev = m.group(1) if m else "unknown"
dist_dir = os.path.join(repo, "apps/web/dist")
bundle_kb = 0
if os.path.isdir(dist_dir):
    total_b = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(dist_dir) for f in fs)
    bundle_kb = round(total_b / 1024)
start_t = v.get("startTime") or 0
end_t = max((r.get("endTime") or start_t for r in v.get("testResults", [])), default=start_t)
suite_ms = max(0, int(end_t - start_t))
baseline = {
    "commit": commit,
    "branch": branch,
    "gitDirty": git_dirty,
    "suiteCount": v.get("numTotalTestSuites", 0),
    "caseCount": v.get("numTotalTests", 0),
    "passedCount": v.get("numPassedTests", 0),
    "failedCount": v.get("numFailedTests", 0),
    "skippedCount": v.get("numPendingTests", 0) + v.get("numTodoTests", 0),
    "buildMs": build_ms,
    "suiteMs": suite_ms,
    "twinSha": sha_lines,
    "twinShaEqual": len(set(sha_lines)) == 1 and len(sha_lines) == 2,
    "engineRev": engine_rev,
    "webBundleKB": bundle_kb,
    "nodeEnv": {"node": subprocess.check_output(["node", "-v"], text=True).strip()},
}
json.dump(baseline, open(dest, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print(f"基线已落盘: {dest} (suites={baseline['suiteCount']}, cases={baseline['caseCount']}, bundleKB={bundle_kb}, engineRev={engine_rev})")
PY
      ok "baseline-written"
    else
      no "baseline-written"
    fi
  else
    log "已存在基线 ${baseline_file}（如需更新请传 UPDATE_BASELINE=1）"
  fi
}

gate_g1() {
  log "G1 契约冒烟 → $OUT"
  step smoke run_web_vitest run \
    src/features/hmi-editor/hmi-route-and-design.test.ts \
    src/features/hmi-editor/components/useHmiLiveTelemetry.test.ts \
    src/contracts/sx5h-executive-and-v2-e2e.test.ts \
    src/contracts/controlled-tuning-inspector.test.ts \
    --reporter=json --outputFile="$OUT/vitest.json"

  step no-skip-scan bash -c \
    "! grep -RInE '\\b(it|test|describe)\\.(skip|only|todo)\\(|\\bxit\\(' apps/web/src packages --include='*.test.ts' --include='*.test.tsx'"
}

gate_g2() {
  log "G2 全量回归 → $OUT"
  step full-suite run_web_vitest run --reporter=json --outputFile="$OUT/vitest-g2.json"

  local baseline_file="$REPO/reports/baseline/baseline.json"
  if [ ! -f "$baseline_file" ]; then
    no "case-floor-missing-baseline"
    echo "缺少基线文件 $baseline_file，请先运行 G0"
    return
  fi

  step case-floor node -e "
    const fs = require('fs');
    const r = JSON.parse(fs.readFileSync('$OUT/vitest-g2.json', 'utf8'));
    const f = JSON.parse(fs.readFileSync('$baseline_file', 'utf8'));
    const total = r.numTotalTests || 0;
    const skipped = (r.numPendingTests || 0) + (r.numTodoTests || 0);
    const failed = r.numFailedTests || 0;
    if (skipped > 0) { console.error('禁止 skipped/todo：发现 ' + skipped + ' 条'); process.exit(1); }
    if (failed > 0) { console.error('存在失败用例：' + failed + ' 条'); process.exit(1); }
    if (total < f.caseCount) { console.error('用例数下降：' + total + ' < 基线 ' + f.caseCount); process.exit(1); }
    console.log('用例数 ' + total + ' >= 基线 ' + f.caseCount + ', skipped=0, failed=0 OK');
  "
}

gate_g3() {
  log "G3 陌生行业泛化与变异矩阵 → $OUT"
  local gen
  gen="$(find_gen_fixtures)"
  if [ -z "$gen" ]; then
    no "gen-fixtures-missing"
    echo "未找到 gen-fixtures.mjs"
    return
  fi
  step fixtures node "$gen" --out "$REPO/fixtures/synthetic" --seed 20261208 --mutate 200
  if [ -f "$REPO/apps/web/src/contracts/generic-json-contract.test.ts" ]; then
    step matrix-eval run_web_vitest run src/contracts/generic-json-contract.test.ts \
      --reporter=json --outputFile="$OUT/vitest.json"
  else
    no "generic-json-contract-missing"
    echo "缺少 apps/web/src/contracts/generic-json-contract.test.ts"
  fi
}

is_3d_ngx_reachable() {
  local base="$1"
  local html=""
  html="$(curl --noproxy '*' -sS --max-time 3 "$base/" 2>/dev/null || true)"
  if printf '%s' "$html" | grep -qE '__ngx_5173_clean_v2|智慧能源管理平台'; then
    return 0
  fi
  html="$(curl --noproxy '*' -sS --max-time 3 "$base/ngx/" 2>/dev/null || true)"
  if printf '%s' "$html" | grep -qE '__ngx_5173_clean_v2|智慧能源管理平台'; then
    return 0
  fi
  return 1
}

gate_g4() {
  log "G4 2D 交互与所见即所得 E2E → $OUT"
  local base="${BASE_URL:-http://127.0.0.1:5173}"
  if [ -f "$REPO/scripts/acceptance/cdp-e2e.mjs" ]; then
    if ! is_3d_ngx_reachable "$base"; then
      warn "端口 ${base} 未托管 3d-ngx，交由 cdp-e2e.mjs 自动启用临时隔离前端端口执行 G4/G5"
    fi
    step cdp-e2e node "$REPO/scripts/acceptance/cdp-e2e.mjs" --app "$base" --out "$OUT"
  else
    no "cdp-e2e-missing"
    echo "缺少 scripts/acceptance/cdp-e2e.mjs"
    return
  fi
  if is_3d_ngx_reachable "$base" && [ -f "$REPO/scripts/verify-wysiwyg.mjs" ]; then
    step wysiwyg node "$REPO/scripts/verify-wysiwyg.mjs" --app "$base"
  fi
}

gate_g5() {
  log "G5 2D/3D 双端一致 → $OUT"
  step twin-sha shasum -a 256 apps/web/public/twin-visual-v3.html apps/web/public/twin-api-bridge-v3.js
  if [ -f "apps/web/public/twin-visual-v3.html" ] && [ ! -e "apps/web/public/twin-engine.html" ]; then
    ok "twin-single-source"
  else
    no "twin-single-source"
  fi
  step twin-contract run_web_vitest run src/contracts/twin-v2-contract.test.ts \
    --reporter=json --outputFile="$OUT/vitest.json"
}

gate_g6() {
  log "G6 前后端工控五道护栏 → $OUT"
  local fe_tests=("src/contracts/controlled-tuning-inspector.test.ts")
  if [ -f "$REPO/apps/web/src/contracts/control-guardrail-and-live.test.ts" ]; then
    fe_tests+=("src/contracts/control-guardrail-and-live.test.ts")
  fi
  step fe-guardrail run_web_vitest run "${fe_tests[@]}" \
    --reporter=json --outputFile="$OUT/vitest.json"

  if [ -n "${GUARD_SERVER_DIR:-}" ] && [ -d "$GUARD_SERVER_DIR" ] && command -v mvn >/dev/null 2>&1; then
    step be-guardrail bash -c \
      "cd '$GUARD_SERVER_DIR' && set -o pipefail && mvn -o -pl guard-energy -am test -Dtest='com.guard.energy.**.*Test' -Dsurefire.failIfNoSpecifiedTests=false -B"
  else
    warn "未检测到 guard-server 或 mvn，跳过后端护栏单测（正式放行必须开启）"
  fi
}

gate_g8() {
  log "G8 Item 3 三类账号运行时矩阵与四断点视觉门禁 → $OUT"
  local visual_script="$REPO/scripts/acceptance/visual-gate.mjs"
  if [ ! -f "$visual_script" ]; then
    no "item3-visual-gate-missing"
    echo "缺少 scripts/acceptance/visual-gate.mjs"
    return
  fi
  local base="${PREVIEW_URL:-${BASE_URL:-https://43.143.117.44}}"
  local config="${VISUAL_GATE_CONFIG:-$REPO/scripts/acceptance/runtime-matrix.json}"
  local before_dir="${VISUAL_GATE_BEFORE_DIR:-$REPO/reports/visual-baseline}"
  if [ -n "$base" ]; then
    step item3-visual-gate node "$visual_script" --config "$config" --app "$base" --before-dir "$before_dir" --out "$OUT/item3-visual"
  else
    warn "缺少 PREVIEW_URL/BASE_URL：运行 dry-run 仅产出阻塞清单，不伪造运行时通过"
    step item3-visual-gate-dry-run node "$visual_script" --config "$config" --dry-run --out "$OUT/item3-visual"
    no "item3-preview-address-blocked"
    echo "恢复条件：设置 PREVIEW_URL（预览环境可达）后重跑 G8"
  fi
}

gate_g7() {
  log "G7 性能与包体门禁（P1/P2/P4） → $OUT"
  local perf_script="$REPO/scripts/acceptance/perf-and-bundle-gate.mjs"
  if [ ! -f "$perf_script" ]; then
    perf_script="$SCRIPT_DIR/perf-and-bundle-gate.mjs"
  fi
  if [ ! -f "$perf_script" ]; then
    no "perf-and-bundle-gate-missing"
    echo "缺少 scripts/acceptance/perf-and-bundle-gate.mjs"
    return
  fi

  local base="${BASE_URL:-http://127.0.0.1:5173}"
  if is_3d_ngx_reachable "$base"; then
    step perf-and-bundle node "$perf_script" --repo "$REPO" --app "$base" --out "$OUT"
  elif [ "${ALLOW_OFFLINE_G7:-0}" = "1" ]; then
    warn "前端未启动（${base}）：ALLOW_OFFLINE_G7=1 仅校验 P4 包体（非完整 G7 放行证据）"
    step perf-bundle-offline-p4 node "$perf_script" --repo "$REPO" --app "$base" --offline-p4-only --out "$OUT"
  elif [ -d "$REPO/apps/web/dist" ]; then
    warn "端口 ${base} 未托管 3d-ngx：自动托管最新 apps/web/dist 临时端口执行 P1+P2+P4"
    step perf-and-bundle-dist node "$perf_script" --repo "$REPO" --app "$base" --ephemeral-dist --out "$OUT"
  else
    no "frontend-unreachable-g7"
    echo "前端未启动：${base}（且缺少 apps/web/dist；请先运行 G0 构建或启动 3d-ngx）"
  fi
}

# ---------------- 汇总（真实解析 vitest.json，拒绝假绿） ----------------
summary() {
  local end_ms duration_ms
  end_ms="$(python3 -c 'import time; print(int(time.time()*1000))')"
  duration_ms=$((end_ms - START_EPOCH_MS))
  python3 - "$OUT" "$GATE" "$FAILED" "$duration_ms" "$GIT_DIRTY" "$REPO" <<'PY'
import json, os, sys, datetime
out, gate, failed, duration_ms, git_dirty, repo = (
    sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5] == "true", sys.argv[6]
)
steps = []
p = os.path.join(out, "steps.txt")
if os.path.exists(p):
    for line in open(p, encoding="utf-8"):
        line = line.strip()
        if "|" in line:
            st, name = line.split("|", 1)
            steps.append({"step": name, "status": "pass" if st == "PASS" else "fail"})

passed_steps = sum(1 for s in steps if s["status"] == "pass")
vitest_path = os.path.join(out, "vitest-g2.json")
if not os.path.exists(vitest_path):
    vitest_path = os.path.join(out, "vitest.json")
g7_sub_path = os.path.join(out, "G7-A1.json")
baseline_path = os.path.join(repo, "reports/baseline/baseline.json")

baseline_count = None
if os.path.exists(baseline_path):
    try:
        baseline_count = json.load(open(baseline_path, encoding="utf-8")).get("caseCount")
    except Exception:
        pass

extra_artifacts = []
g7_sub = None
if os.path.exists(g7_sub_path):
    try:
        g7_sub = json.load(open(g7_sub_path, encoding="utf-8"))
        extra_artifacts.extend(g7_sub.get("artifacts", []))
    except Exception:
        g7_sub = None

if os.path.exists(vitest_path):
    v = json.load(open(vitest_path, encoding="utf-8"))
    total_cases = int(v.get("numTotalTests", 0))
    passed_cases = int(v.get("numPassedTests", 0))
    failed_cases = int(v.get("numFailedTests", 0))
    skipped_cases = int(v.get("numPendingTests", 0)) + int(v.get("numTodoTests", 0))
    assertion_count = sum(
        len(ar.get("assertionResults", []))
        for ar in v.get("testResults", [])
    )
elif g7_sub and gate.upper() == "G7":
    c = g7_sub.get("cases", {})
    total_cases = int(c.get("total", len(steps)))
    passed_cases = int(c.get("passed", passed_steps))
    failed_cases = int(c.get("failed", len(steps) - passed_steps))
    skipped_cases = int(c.get("skipped", 0))
    assertion_count = g7_sub.get("assertions", {}).get("count")
else:
    total_cases = len(steps)
    passed_cases = passed_steps
    failed_cases = len(steps) - passed_steps
    skipped_cases = 0
    assertion_count = None

is_fail = bool(failed or passed_steps != len(steps) or failed_cases > 0 or skipped_cases > 0)
failures = [
    {"caseId": s["step"], "class": "product", "evidence": f"{out}/{s['step']}.log"}
    for s in steps if s["status"] == "fail"
]
if g7_sub and g7_sub.get("failures"):
    seen_ids = {f["caseId"] for f in failures}
    for gf in g7_sub["failures"]:
        if gf.get("caseId") not in seen_ids:
            item = {"caseId": str(gf["caseId"]), "class": gf.get("class", "product")}
            for opt_k in ("evidence", "repro", "owner", "issueId"):
                if gf.get(opt_k):
                    item[opt_k] = str(gf[opt_k])
            failures.append(item)
if skipped_cases > 0:
    failures.append({
        "caseId": "zero-skip-policy",
        "class": "test",
        "evidence": vitest_path,
    })
if is_fail and not failures:
    failures.append({
        "caseId": gate.upper(),
        "class": "product",
        "evidence": out,
    })

delta = (total_cases - baseline_count) if (baseline_count is not None and os.path.exists(vitest_path)) else None
notes = []
if git_dirty:
    notes.append("gitDirty=true (ALLOW_DIRTY local run; not valid for formal release)")
if os.environ.get("SKIP_BUILD") == "1":
    notes.append("SKIP_BUILD=1 (not valid for formal release)")
if os.environ.get("ALLOW_OFFLINE_G7") == "1":
    notes.append("ALLOW_OFFLINE_G7=1 (offline P4 bundle check only; not valid for formal full-G7 release)")
if g7_sub and g7_sub.get("notes"):
    notes.append(str(g7_sub["notes"]))

valid_gates = {"G0", "G1", "G2", "G3", "G4", "G5", "G6", "G7", "G8"}
valid_roles = {"A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8"}
raw_gate = gate.upper()
resolved_gate = raw_gate if raw_gate in valid_gates else "G2"
raw_role = os.environ.get("ROLE", "A1" if resolved_gate in {"G0", "G7", "G8"} else "A0")
resolved_role = raw_role if raw_role in valid_roles else "A0"

artifact_list = [f"{out}/{s['step']}.log" for s in steps]
if os.path.exists(vitest_path):
    artifact_list.append(vitest_path)
for ea in extra_artifacts:
    if ea not in artifact_list:
        artifact_list.append(ea)

mock_used = (os.environ.get("MOCK_USED", "false") == "true") or bool(g7_sub and g7_sub.get("mockUsed"))

doc = {
    "gateId": resolved_gate,
    "role": resolved_role,
    "status": "fail" if is_fail else "pass",
    "cases": {
        "total": total_cases,
        "passed": passed_cases,
        "failed": failed_cases,
        "skipped": skipped_cases,
    },
    "assertions": {
        "count": assertion_count,
        "baselineCount": baseline_count,
        "delta": delta,
    },
    "failures": failures,
    "artifacts": artifact_list,
    "mockUsed": mock_used,
    "durationMs": max(0, duration_ms),
    "generatedAt": datetime.datetime.now(datetime.timezone.utc).astimezone().isoformat(timespec="seconds"),
    **({"notes": "; ".join(dict.fromkeys(notes))} if notes else {}),
}
path = os.path.join(out, "report.json")
json.dump(doc, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("\n报告：" + path)
print(json.dumps({
    "status": doc["status"],
    "steps": f"{passed_steps}/{len(steps)}",
    "cases": doc["cases"],
    "durationMs": duration_ms,
}, ensure_ascii=False))
if is_fail:
    sys.exit(1)
PY
  [ $? -eq 0 ] || FAILED=1
}

if [ "$GATE" = "G8" ] || [ "$GATE" = "g8" ]; then
  command -v node >/dev/null 2>&1 || { no "node-not-found"; exit 2; }
  [ -f "$REPO/scripts/acceptance/visual-gate.mjs" ] || { no "item3-visual-gate-missing"; exit 2; }
else
  require
fi
case "$GATE" in
  G0|g0) gate_g0 ;;
  G1|g1) gate_g1 ;;
  G2|g2) gate_g2 ;;
  G3|g3) gate_g3 ;;
  G4|g4) gate_g4 ;;
  G5|g5) gate_g5 ;;
  G6|g6) gate_g6 ;;
  G7|g7) gate_g7 ;;
  G8|g8) gate_g8 ;;
  nightly|ci) gate_g0; gate_g1; gate_g2; gate_g3; gate_g5; gate_g6 ;;
  all)   gate_g0; gate_g1; gate_g2; gate_g3; gate_g4; gate_g5; gate_g6; gate_g7; gate_g8 ;;
  *) echo "未知门禁：$GATE（可选 G0–G8 / nightly / all）"; exit 2 ;;
esac

summary
[ "$FAILED" -eq 0 ] || { echo; echo "门禁未通过：$OUT"; exit 1; }
echo; echo "门禁通过：$OUT"
