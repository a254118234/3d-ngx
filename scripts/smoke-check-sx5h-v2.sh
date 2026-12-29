#!/usr/bin/env bash
#
# smoke-check-sx5h-v2.sh —— 腾讯云上线后 v2 逐项冒烟与接口自检脚本
#
# 覆盖 6 大验收门禁：
#   1. 网关路由、压缩模型体积 (<= 5MB) 与旧入口安全封堵 (/scene/ 301, /api/ai-studio/ 401)
#   2. 物理子树设备权限收口 (医院园区直属 2 台 vs includeDescendants=true 精确 36 台)
#   3. 正交快通道 /api/energy/scope-summary (36 台诚实计数、分级新鲜度、零伪造)
#   4. 正交慢通道 /api/energy/comprehensive (coverage.devicesTotal=36、未装表区域 UNMETERED)
#   5. 医院全院区总览 (7eb44bf0) 医院领导只读视角微件核验 (6 张经营保障卡、readonly=true)
#   6. 工控受控启停 /api/energy/control/switch (领导屏 403 拦截、机房未接网关设备 unverifiable 阻断盲发 + lastControlAudit 落库)
#
# 用法：
#   bash scripts/smoke-check-sx5h-v2.sh
#   TB_BASE="https://www.nyws.site" TB_USER="${TB_USER:?set TB_USER}" TB_PASS="${TB_PASS:?set TB_PASS}" bash scripts/smoke-check-sx5h-v2.sh
#
set -euo pipefail

PRIMARY_BASE="${TB_BASE:-https://www.nyws.site}"
FALLBACK_BASE="https://43.143.117.44"
TB_USER="${TB_USER:?set TB_USER}"
TB_PASS="${TB_PASS:?set TB_PASS}"

SX5H_CAMPUS_SITE="f25be590-ef35-11f1-ab10-4ba0b32640cd"
SX5H_PLANT_SITE="f272f000-ef35-11f1-ab10-4ba0b32640cd"
SX5H_CAMPUS_SCENE="7eb44bf0-ef85-11f1-ab10-4ba0b32640cd"
SX5H_PLANT_SCENE="7b24b900-ef37-11f1-ab10-4ba0b32640cd"

PASS_CNT=0
FAIL_CNT=0

step() { printf '\n\033[1;36m━━ %s\033[0m\n' "$*"; }
pass() { PASS_CNT=$((PASS_CNT + 1)); printf '  \033[32m✓ [PASS]\033[0m %s\n' "$*"; }
fail() { FAIL_CNT=$((FAIL_CNT + 1)); printf '  \033[31m✗ [FAIL]\033[0m %s\n' "$*" >&2; }

BASE="$PRIMARY_BASE"
if ! curl -sk --max-time 6 -o /dev/null "${BASE}/healthz" 2>/dev/null; then
  BASE="$FALLBACK_BASE"
fi
printf '目标环境: %s\n' "$BASE"

# ── 1. 网关、静态资产与安全门禁 ─────────────────────────────────────
step "1/6 网关探活、静态资产体积与旧入口安全封堵"

HZ_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "${BASE}/healthz" || echo 000)"
[[ "$HZ_CODE" == "200" ]] && pass "GET /healthz -> HTTP 200" || fail "GET /healthz -> HTTP ${HZ_CODE} (期望 200)"

NGX_HTML="$(curl -sk --max-time 12 "${BASE}/ngx/" || true)"
if echo "$NGX_HTML" | grep -q '/ngx/assets/' && ! echo "$NGX_HTML" | grep -q 'app-root'; then
  pass "GET /ngx/ 命中独立 SPA 产物且未落入 Angular app-root 兜底"
else
  fail "GET /ngx/ 未包含 /ngx/assets/ 或误落入 app-root 兜底"
fi

HMI_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "${BASE}/ngx/digital-twin/hmi/hmi-sx5h-basement-2d" || echo 000)"
[[ "$HMI_CODE" == "200" ]] && pass "GET /ngx/digital-twin/hmi/hmi-sx5h-basement-2d 深链回退 -> HTTP 200" || fail "2D 工艺深链返回 HTTP ${HMI_CODE}"

GLB_BYTES="$(curl -skI --max-time 12 "${BASE}/models/sx5h_basement_plant.glb" | awk 'tolower($1)=="content-length:" {gsub(/\r/,"",$2); print $2}' | tail -1)"
if [[ -n "${GLB_BYTES:-}" ]] && [[ "$GLB_BYTES" -gt 1000000 ]] && [[ "$GLB_BYTES" -le 5242880 ]]; then
  pass "HEAD /models/sx5h_basement_plant.glb 原始体积 = ${GLB_BYTES} 字节 (<= 5 MB 门禁达标)"
else
  # 若开启 gzip 返回无 Content-Length，改用流式字节统计
  GLB_DL="$(curl -sk --max-time 25 -o /dev/null -w '%{size_download}' "${BASE}/models/sx5h_basement_plant.glb" || echo 0)"
  if [[ "$GLB_DL" -gt 500000 ]] && [[ "$GLB_DL" -le 5242880 ]]; then
    pass "GET /models/sx5h_basement_plant.glb 传输体积 = ${GLB_DL} 字节 (<= 5 MB 门禁达标)"
  else
    fail "sx5h_basement_plant.glb 体积异常 (Content-Length=${GLB_BYTES:-无}, 下载=${GLB_DL:-0})"
  fi
fi

SCENE_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "${BASE}/scene/" || echo 000)"
[[ "$SCENE_CODE" == "301" ]] && pass "GET /scene/ -> HTTP 301 永久重定向至 /ngx/" || fail "GET /scene/ -> HTTP ${SCENE_CODE} (期望 301)"

AI_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 10 "${BASE}/api/ai-studio/widget-library" || echo 000)"
[[ "$AI_CODE" == "401" ]] && pass "未登录 GET /api/ai-studio/widget-library -> HTTP 401 (裸奔口已封堵)" || fail "未登录 /api/ai-studio/widget-library -> HTTP ${AI_CODE} (期望 401)"

# ── 2. 登录与物理子树设备收口 ───────────────────────────────────────
step "2/6 平台鉴权登录与医院物理子树设备对账 (2 台直属 + 34 台地下机房 = 36 台)"

TOKEN="$(curl -sk --max-time 12 -X POST "${BASE}/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"${TB_USER}\",\"password\":\"${TB_PASS}\"}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin).get("token",""))' 2>/dev/null || true)"

if [[ -z "$TOKEN" ]]; then
  fail "POST /api/auth/login 未获取到 JWT Token，中止后续接口核验"
  exit 1
fi
pass "POST /api/auth/login 成功获取 Bearer Token"

AUTH_HDR=(-H "X-Authorization: Bearer ${TOKEN}" -H "Accept: application/json")

DIRECT_JSON="$(curl -sk --max-time 12 "${AUTH_HDR[@]}" \
  "${BASE}/api/energy/site-devices?siteId=${SX5H_CAMPUS_SITE}&includeDescendants=false&pageSize=100&page=0")"
DIRECT_CNT="$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(str(d.get("totalElements")) + ":" + str(d.get("forbidden")))' "$DIRECT_JSON" 2>/dev/null || echo err)"
[[ "$DIRECT_CNT" == "2:False" ]] && pass "园区直属设备 (includeDescendants=false) = 2 台 (总表 + 屋面气象站)" || fail "园区直属设备返回异常: ${DIRECT_CNT}"

SUBTREE_JSON="$(curl -sk --max-time 12 "${AUTH_HDR[@]}" \
  "${BASE}/api/energy/site-devices?siteId=${SX5H_CAMPUS_SITE}&includeDescendants=true&pageSize=100&page=0")"
SUBTREE_CHECK="$(python3 - "$SUBTREE_JSON" "$SX5H_CAMPUS_SITE" "$SX5H_PLANT_SITE" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
sites = set(d.get("resolvedSiteIds") or [])
ok = (
    d.get("totalElements") == 36
    and d.get("forbidden") is False
    and sys.argv[2] in sites
    and sys.argv[3] in sites
)
plant_dev = next((x["id"] for x in (d.get("data") or []) if x.get("siteId") == sys.argv[3]), "")
print(f"{'OK' if ok else 'BAD'}|{d.get('totalElements')}|{plant_dev}")
PY
)"
IFS='|' read -r SUB_FLAG SUB_TOTAL SAMPLE_PLANT_DEV <<< "$SUBTREE_CHECK"
if [[ "$SUB_FLAG" == "OK" ]]; then
  pass "园区物理子树设备 (includeDescendants=true) = 36 台，含父院区与 10号楼地下机房"
else
  fail "园区物理子树设备校验未通过 (totalElements=${SUB_TOTAL})"
fi

# ── 3. 快通道 scope-summary ────────────────────────────────────────
step "3/6 快通道 GET /api/energy/scope-summary 诚实计数与分级新鲜度"

SUMMARY_JSON="$(curl -sk --max-time 12 "${AUTH_HDR[@]}" \
  "${BASE}/api/energy/scope-summary?scopeType=site&scopeId=${SX5H_CAMPUS_SITE}&includeDescendants=true")"
SUMMARY_CHECK="$(python3 - "$SUMMARY_JSON" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
c = d.get("counts") or {}
inst = d.get("instant") or {}
alarms = d.get("alarms") or {}
total = c.get("total")
rep = c.get("reporting", -1)
unconn = c.get("unconnected", -1)
fresh = (inst.get("inletActivePowerKw") or {}).get("freshness")
ok = (
    total == 36
    and (rep + unconn) == 36
    and fresh in ("FRESH", "STALE", "UNREPORTED")
    and "byGroup" in alarms
)
print(f"{'OK' if ok else 'BAD'}|total={total},reporting={rep},unconnected={unconn},inletFresh={fresh}")
PY
)"
IFS='|' read -r SUM_FLAG SUM_DETAIL <<< "$SUMMARY_CHECK"
[[ "$SUM_FLAG" == "OK" ]] && pass "scope-summary 校验通过 (${SUM_DETAIL})" || fail "scope-summary 校验异常 (${SUM_DETAIL})"

# ── 4. 慢通道 comprehensive 子树与 UNMETERED 拆解 ───────────────────
step "4/6 慢通道 GET /api/energy/comprehensive 覆盖率与待装分项表诚实标识"

COMP_JSON="$(curl -sk --max-time 15 "${AUTH_HDR[@]}" \
  "${BASE}/api/energy/comprehensive?siteId=${SX5H_CAMPUS_SITE}&granularity=day&includeDescendants=true&groupBy=childAsset")"
COMP_CHECK="$(python3 - "$COMP_JSON" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
cov = d.get("coverage") or {}
bd = d.get("breakdown") or []
unmetered_ok = all((row.get("kwh") is None) for row in bd if row.get("meterStatus") == "UNMETERED")
ok = cov.get("devicesTotal") == 36 and isinstance(bd, list) and unmetered_ok
print(f"{'OK' if ok else 'BAD'}|devicesTotal={cov.get('devicesTotal')},breakdownRows={len(bd)},unmeteredNullKwh={unmetered_ok}")
PY
)"
IFS='|' read -r COMP_FLAG COMP_DETAIL <<< "$COMP_CHECK"
[[ "$COMP_FLAG" == "OK" ]] && pass "comprehensive 子树拆解校验通过 (${COMP_DETAIL})" || fail "comprehensive 校验异常 (${COMP_DETAIL})"

# ── 5. 医院全院区总览 (7eb44bf0) 院领导视角微件核验 ────────────────
step "5/6 医院全院区总览 (7eb44bf0) 医院领导经营与后勤保障视角核验"

WIDGETS_JSON="$(curl -sk --max-time 12 "${AUTH_HDR[@]}" \
  "${BASE}/api/energy/topologies/${SX5H_CAMPUS_SCENE}/scene-widgets")"
WIDGETS_CHECK="$(python3 - "$WIDGETS_JSON" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
ws = d.get("widgets") or []
types = [w.get("type") for w in ws]
expected = [
    "hospital-energy-overview-card",
    "hospital-zone-breakdown-card",
    "hospital-energy-trend-card",
    "hospital-assurance-posture-card",
    "hospital-safety-brief-card",
    "hospital-patrol-nav-card",
]
has_control = any(t == "control-bar" or w.get("controls") for t, w in zip(types, ws))
raw = json.dumps(d, ensure_ascii=False)
has_om_noise = any(k in raw for k in ("discharge_pressure_kpa", "ipm_temp_c", "40057", "loadShare"))
ok = (types == expected) and (d.get("readonly") is True) and (not has_control) and (not has_om_noise)
print(f"{'OK' if ok else 'BAD'}|readonly={d.get('readonly')},cards={len(ws)},hasControl={has_control},hasOmNoise={has_om_noise}")
PY
)"
IFS='|' read -r WID_FLAG WID_DETAIL <<< "$WIDGETS_CHECK"
[[ "$WID_FLAG" == "OK" ]] && pass "院区总览微件严格对齐院领导 6 卡且零运维噪音 (${WID_DETAIL})" || fail "院区总览微件未对齐院领导视角 (${WID_DETAIL})"

# ── 6. 受控启停联锁阻断与控制审计落库 ──────────────────────────────
step "6/6 工控受控启停门禁 (领导只读屏 403 拦截 + 机房未联网设备阻断盲发 + 审计落库)"

if [[ -n "${SAMPLE_PLANT_DEV:-}" ]]; then
  READONLY_CODE="$(curl -sk -o /dev/null -w '%{http_code}' --max-time 12 -X POST "${BASE}/api/energy/control/switch" \
    "${AUTH_HDR[@]}" -H 'Content-Type: application/json' \
    -d "{\"deviceId\":\"${SAMPLE_PLANT_DEV}\",\"targetState\":\"START\",\"sceneId\":\"${SX5H_CAMPUS_SCENE}\",\"reason\":\"冒烟测试领导屏只读拦截\"}")"
  [[ "$READONLY_CODE" == "403" ]] && pass "院领导只读大屏 (${SX5H_CAMPUS_SCENE}) 下发控制 -> HTTP 403 严格拦截" || fail "院领导只读大屏控制拦截返回 HTTP ${READONLY_CODE} (期望 403)"

  PLANT_CTL_JSON="$(curl -sk --max-time 12 -X POST "${BASE}/api/energy/control/switch" \
    "${AUTH_HDR[@]}" -H 'Content-Type: application/json' \
    -d "{\"deviceId\":\"${SAMPLE_PLANT_DEV}\",\"targetState\":\"START\",\"sceneId\":\"${SX5H_PLANT_SCENE}\",\"reason\":\"冒烟测试机房联锁校验\"}")"
  PLANT_CTL_CHECK="$(python3 - "$PLANT_CTL_JSON" <<'PY'
import json, sys
d = json.loads(sys.argv[1])
ok = (d.get("ok") is False) and (d.get("receiptState") in ("unverifiable", "rejected")) and bool(d.get("commandId"))
print(f"{'OK' if ok else 'BAD'}|receiptState={d.get('receiptState')},reason={d.get('blockedReason')}")
PY
)"
  IFS='|' read -r CTL_FLAG CTL_DETAIL <<< "$PLANT_CTL_CHECK"
  [[ "$CTL_FLAG" == "OK" ]] && pass "未接网关/未开远控位设备拒绝盲发 (${CTL_DETAIL})" || fail "机房设备联锁门禁返回异常 (${CTL_DETAIL})"

  AUDIT_JSON="$(curl -sk --max-time 12 "${AUTH_HDR[@]}" \
    "${BASE}/api/plugins/telemetry/DEVICE/${SAMPLE_PLANT_DEV}/values/attributes/SERVER_SCOPE?keys=lastControlAudit")"
  if echo "$AUDIT_JSON" | grep -q 'lastControlAudit'; then
    pass "设备 SERVER_SCOPE 已写入 lastControlAudit 控制审计记录"
  else
    fail "未查询到设备 SERVER_SCOPE 的 lastControlAudit 控制审计记录"
  fi
else
  fail "未能从子树列表中提取地下机房设备 UUID，跳过控制门禁实测"
fi

printf '\n════════════════════════════════════════════════════════════\n'
if [[ "$FAIL_CNT" -eq 0 ]]; then
  printf '\033[32m✓ 全部 %d 项腾讯云上线冒烟自检通过（0 失败）！\033[0m\n' "$PASS_CNT"
  exit 0
else
  printf '\033[31m✗ 通过 %d 项，失败 %d 项，请按上方 [FAIL] 项排查。\033[0m\n' "$PASS_CNT" "$FAIL_CNT"
  exit 1
fi
