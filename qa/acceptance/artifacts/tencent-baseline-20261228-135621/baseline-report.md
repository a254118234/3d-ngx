# 腾讯云改前基线只读采集

- 采集时间：2026-12-28（Asia/Shanghai）
- 固定目标：`https://43.143.117.44`
- 模式：只读 GET、匿名浏览器采集。未启动本地服务、未使用本地 fallback、未 SSH 探测、未向远端写入、未修改业务代码。
- 产物根目录：`qa/acceptance/artifacts/tencent-baseline-20261228-135621`

## 执行命令

1. `node /Users/cuijinlong/orca/workspaces/item3-acceptance/qa/acceptance/release-smoke.mjs --base-url https://43.143.117.44 --out qa/acceptance/artifacts/tencent-baseline-20261228-135621/release-smoke --timeout-ms 12000`
2. `NODE_TLS_REJECT_UNAUTHORIZED=0 node /Users/cuijinlong/orca/workspaces/item3-acceptance/qa/acceptance/release-smoke.mjs --base-url https://43.143.117.44 --out qa/acceptance/artifacts/tencent-baseline-20261228-135621/release-smoke-tls-insecure --timeout-ms 12000`
3. `node 3d-ngx/scripts/acceptance/visual-gate.mjs --config 3d-ngx/scripts/acceptance/runtime-matrix.json --app https://43.143.117.44 --dry-run --out qa/acceptance/artifacts/tencent-baseline-20261228-135621/g8-dry-run`
4. `node 3d-ngx/scripts/acceptance/visual-gate.mjs --config /tmp/runtime-matrix-available.json --app https://43.143.117.44 --out qa/acceptance/artifacts/tencent-baseline-20261228-135621/g8-runtime-available`
5. 使用临时只读 CDP 采集器 `/tmp/anonymous-baseline.mjs`，以 Chrome `--ignore-certificate-errors` 访问固定目标，采集下列五个页面的四断点截图、DOM 和 CSS 运行时信息。

## 现网健康与静态入口

| 检查 | 结果 | 证据 |
|---|---|---|
| `/health` | HTTP 200，`text/html;charset=UTF-8`，4372 bytes。返回 SPA HTML，未返回结构化健康 JSON | `static-probes/health.headers`, `health.body`, `release-smoke-tls-insecure/release-smoke.json` |
| `/version` | HTTP 200，`text/html;charset=UTF-8`，4372 bytes。release-smoke 仅因正文非空判定 `versionPresent=true`，未观察到结构化版本字段 | `static-probes/version.headers`, `version.body`, `release-smoke-tls-insecure/release-smoke.json` |
| `/` 静态入口 | HTTP 200，`text/html;charset=UTF-8`，4372 bytes | `static-probes/static-entry.headers`, `static-entry.body`, `release-smoke-tls-insecure/release-smoke.json` |
| 哈希 JS/CSS 资源 | 18 个入口引用资源均 HTTP 200，详见状态与字节数 | `static-probes/asset-probes.json` |

首轮 release-smoke 未绕过 TLS 校验时三项 fetch 均失败，原因是 IP 访问的证书 SAN 不包含 `43.143.117.44`。仅为只读采集设置 `NODE_TLS_REJECT_UNAUTHORIZED=0` 后三项 HTTP 检查均通过。回滚版本一致性因未提供改前/改后版本值而跳过。

## G8 视觉门禁

- `g8-dry-run/item3-visual-gate.json` 保留原 G8 预检结果。目标、Chrome、Node、运行依赖和静态契约通过。阻塞为未配置架构蓝图、未配置前端改造节点、缺少 `SYS_ADMIN` 账号。
- `g8-runtime-available/item3-visual-gate.json` 保留使用现有 G8 脚本的运行尝试。匿名页面采集不依赖账号，账号缺失按非阻塞处理。该运行尝试未形成角色运行用例，登录表单等待超时，原因与静态加载/证书环境有关。

## 四断点匿名基线

固定四断点为 `1600x900`、`1280x800`、`1024x768`、`768x1024`。共采集 5 个 URL × 4 个断点 = 20 组，每组包含 `screenshot.png`、`dom.html`、`dom-css.json`。

| 页面 | URL |
|---|---|
| static-root | `/` |
| login | `/login` |
| overview | `/digital-twin` |
| runtime | `/digital-twin/hmi/030ab280-f126-11f1-8347-5f38497ea076` |
| studio | `/studio/hmi/030ab280-f126-11f1-8347-5f38497ea076` |

证据目录：`anonymous-baseline/<页面>/<宽>x<高>/`。`index.json` 汇总每组的 URL、截图、DOM/CSS 文件和运行时元素计数。

## 未完成项与阻塞

- `SYS_ADMIN` 账号缺失。按任务要求标注为非阻塞，未伪造账号，继续完成匿名 HTTP 和浏览器基线。
- TENANT_ADMIN/CUSTOMER_USER 未纳入最终基线登录结果。没有继续探索账号登录，也没有执行任何写操作。
- `/health` 与 `/version` 的 200 响应是 SPA HTML fallback，缺少可核验的结构化健康/版本载荷。
- 改前/改后版本值未提供，rollback-version-consistency 为 skipped。
- G8 角色运行矩阵在正式脚本中未通过登录阶段，因此本报告的视觉证据属于匿名页面基线，不代表角色权限通过。

## 文件清单

- `release-smoke/release-smoke.json`、`release-smoke/release-smoke.log`
- `release-smoke-tls-insecure/release-smoke.json`、`release-smoke-tls-insecure/release-smoke.log`
- `g8-dry-run/item3-visual-gate.json`、`g8-dry-run/item3-visual-gate.md`
- `g8-runtime-available/item3-visual-gate.json`、`g8-runtime-available/item3-visual-gate.md`
- `anonymous-baseline/index.json`，以及 20 组截图 `screenshot.png`、DOM `dom.html`、CSS/运行时 `dom-css.json`
- `static-probes/curl-probes.tsv`、`asset-probes.json`，以及各路由/资源的 headers/body
