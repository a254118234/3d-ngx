# 本地联调、19 套契约测试与 `/ngx/` 受管静态发布

[返回知识库索引](README.md) · [docs 总览](../README.md) · [架构基线](../../PLATFORM-ARCHITECTURE.md) · [模块与路由](modules-and-routes.md) · [流程与护栏](workflows-and-guardrails.md) · [协同后端开发与发布](../../../iot-rule-engine/docs/platform/operations.md)

本手册涵盖 `3d-ngx` 的 **本地 `:5173` 直连腾讯云开发联调**、**19 套 Vitest 架构契约测试与 CDP 浏览器验收**、**腾讯云 `/ngx/` 独立容器静态受管发布与双历史回滚包保留机制** 以及 **COS 大模型静态资产同步 SOP**。

## 1. 本地 `:5173` 秒级直连腾讯云联调

本地开发无需在本机启动庞大 Java 后端与 PostgreSQL，直接通过内置代理脚本连接腾讯云现网 API 与 WebSocket：

```bash
cd /Users/cuijinlong/Documents/workspace/3d-ngx

# 标准启动（自动清理代理环境变量干扰，监听 http://localhost:5173 并代理 /api 与 /api/ws -> https://43.143.117.44）
bash scripts/dev-local.sh

# 若 5173 端口残留旧进程或 Vite 缓存异常，一键强清并重启：
bash restart-5173.sh
```

> **联调安全提醒**：由于 `:5173` 直连云端真实接口，联调时请优先使用演示项目空间（如平台演示中心）或只读查询；切勿在真实在运供暖项目空间随意点击实控启停。

## 2. 提交与发版前必跑门禁（19 套 Vitest 契约测试 + 生产编译）

```bash
# 1. 运行 apps/web 下全部 19 套架构契约单测与各 packages 子包单测
pnpm --dir apps/web exec vitest run
pnpm -r test

# 2. 运行受管发布器 Python 单测（改动发布脚本时必跑）
python3 -m unittest scripts/test_ngx_release.py

# 3. 生产构建（VITE_ASSET_BASE="" 不可省略，确保产物引用 /ngx/assets/*）
VITE_ASSET_BASE="" pnpm --dir apps/web build

# 4. 代码空白与冲突标记检查
git diff --check
```

### 2.1 核心架构契约测试矩阵（`apps/web/src/contracts/*.test.ts`）

| 契约测试文件 | 守护的架构红线与业务不变量 |
| :--- | :--- |
| `cockpit-nine-menus.test.ts` | 单顶栏、底部场景胶囊坞、九大菜单 × 四角色访问矩阵与只读门控 |
| `control-guardrail-and-live.test.ts` | 零裸 `/api/plugins/rpc/*` 封堵、五道工控安全护栏与实时回执状态机 |
| `controlled-tuning-inspector.test.ts` | 2D/3D 右侧设备检查器 7 项受控连续参数微调与安全上下界/步幅约束 |
| `ai-harness-verbose-workbench.test.ts` | DeepSeek SSE 思维链流式渲染、Verbose 五页签算子检查器与三维飞跃联动 |
| `inspector-select.test.ts` & `tb-layout.test.ts` | 全站 `38px NgxSelect` 自定义下拉禁用裸 `<select>`、全宽单层滚动与淡蓝色表头规范 |
| `demo-center-gsplat-scene.test.ts` | PlayCanvas LCC2 高斯泼溅（3DGS）实景加载时序与 `engineRev` 双锁同步 |
| `sx5h-1to1-surrounding-stats.test.ts` & `sx5h-executive-and-v2-e2e.test.ts` | 园区/医院母本沉淀、`$stateEntity` 订阅、`Contains` 动态子空间发现与 23 槽位零代码改绑 |
| `tianjiao-device-bridge.test.ts` & `tianjiao-stopped-fault-and-manual.test.ts` | 天骄/医院三维设备点击映射、停机备机态（`unit_switch=0`）防误报红灯与原厂手册抽屉 |
| `hmi-drawer-handoff-and-back-nav.test.ts` & `cooling-water-2d-alignment.test.ts` | 2D 组态新建免二次上传、材质对齐与跨场景返回项目列表无损导航 |
| `generic-json-contract.test.ts` & `twin-v2-contract.test.ts` & `twin-scene-fields.test.ts` | 场景 JSON 绑定求值、历史迁移、双场景分级新鲜度字典与 3D iframe 表单一致性 |
| `qweather-server-scope-sync.test.ts` & `leadership-overview.test.ts` | 和风天气 `SERVER_SCOPE` 跨终端同步兜底与院区领导总览单机特写契约 |

- **浏览器 CDP 端到端实测**：本地或预发启动后可执行 `node scripts/acceptance/cdp-e2e.mjs --app http://127.0.0.1:5173 --out reports/G4-artifacts`（以及 `scripts/verify-*.mjs` 系列专项校验脚本）采集冷启动帧率、2D/3D 铭牌截图与控制台零报错证据。

## 3. 腾讯云 `/ngx/` 独立容器受管静态发布与回滚

### 3.1 生产网关与容器挂载拓扑
```text
公网 HTTPS (43.143.117.44 / www.nyws.site / emc.guotai.work)
  └─► energy-gateway (Nginx 容器, /opt/energy-app/nginx/http.d/energy.conf)
        ├─ /ngx/*      ──► energy-static 容器 (宿主机 /opt/demo-app/3d-ngx/dist 挂载至容器 /srv/ngx)
        ├─ /models/*   ──► energy-static 容器 (静态模型目录，只读挂载互不干扰)
        └─ / , /api/*  ──► energy-server 容器 (后端 guard-server-4.4.0.jar + Angular 主门户)
```
- **独立静态部署优势**：更新 `3d-ngx` **完全不需要重打 442 MB 后端 JAR，也严禁重启或清理后端 `energy-server` 容器**。

### 3.2 受管发版流程与双回滚包保留铁律（`deploy-ngx.mjs` + `ngx_release.py`）
1. **先干跑预检，再正式应用**：
   ```bash
   # 1. Dry-run 校验本地 dist 完整性（index.html / twin-visual-v3.html / twin-api-bridge-v3.js / energy-glyph-sprite.svg 及唯一 index-*.js）
   node scripts/deploy-ngx.mjs

   # 2. 正式受管发布
   node scripts/deploy-ngx.mjs --apply
   ```
2. **排他锁与主门户互斥保护**：`ngx_release.py` 在远端通过 `fcntl` 持有排他文件锁直至公网资源校验完成，并与主门户发布互斥，拒绝任何符号链接、空文件或越界未知文件，自动重建 `.gz` 预压缩静态副本。
3. **版本保留铁律**：每次发版前先将当前已验收运行版归档保护；待新版本上线并通过公网 `index.html`、`twin-visual-v3.html`、`engineRev` 及静态资源摘要校验后，**除当前运行版外，按成功上线顺序和 SHA-256 去重保留最近 2 个可独立回滚的历史 ZIP 包**。若验收中断、并发冲突或可用历史包不足 2 个，自动停止删包并报告磁盘使用率。

### 3.3 腾讯云 COS 静态三维模型同步
新增或压缩 `.glb` / `.splat` 大体积模型后，使用 [`scripts/sync-cos-assets.mjs`](../../scripts/sync-cos-assets.mjs) 同步至腾讯云对象存储桶 `nygl-1319210296`，严禁把数十 MB 的未经审批临时测试模型直接塞进 `/ngx/assets/` 主包。
