# CLAUDE.md · 3d-ngx 数字孪生与二维组态前端 AI 研发总入口

> 本文件供 Claude Code 及各类 AI 编程智能体自动加载。**全模型通用研发红线与唯一权威架构基线位于同目录 [`AGENTS.md`](./AGENTS.md) 与 [`PLATFORM-ARCHITECTURE.md`](./PLATFORM-ARCHITECTURE.md)**（协同 Java 后端与 Angular 主门户仓库位于同级目录 `../iot-rule-engine`）。

## 1. 30 秒快速上手导航（渐进式按需加载）

动手前请先执行 `git status -sb` 确认位于 `main` 分支且保留现场改动，随后按任务类型直达对应标准分册：

| 你要处理的任务场景 | 必读文档路径 | 核心内容摘要 |
| :--- | :--- | :--- |
| **工程红线、版本双锁、表单与淡蓝表头规范** | [`AGENTS.md`](./AGENTS.md) · [`PLATFORM-ARCHITECTURE.md`](./PLATFORM-ARCHITECTURE.md) | 禁改 `vite.config.ts`、`engineRev` 双锁（当前 `20261220v131`）、零裸 RPC、2D `px` 固化、TB 控件与全宽单层滚动 |
| **知识库总目录与专项/母本包说明** | [`docs/README.md`](./docs/README.md) · [`docs/platform/README.md`](./docs/platform/README.md) | `docs/` 分层地图、子包文档索引、`public/template-packs/*` 三路 SHA-256 母本保护禁区 |
| **场景 Schema、数据适配与实时遥测绑定** | [`docs/platform/data-and-binding.md`](./docs/platform/data-and-binding.md) | Zod `scene-schema`、`@idt/data-adapter` WebSocket 订阅、`$stateEntity` + 23 槽位动态归一化、COS 资源与母本包契约 |
| **Monorepo 包结构、全量路由、3D/2D 引擎与 UI 标准** | [`docs/platform/modules-and-routes.md`](./docs/platform/modules-and-routes.md) | 六大 `packages/*`、`/ngx/*` 路由表、`Original3dVisualHost` ↔ `twin-visual-v3.html` `postMessage` 协议、GLB `!equipKey` 防叠牌、2D HMI 与 `38px NgxSelect` 检查器标准 |
| **核心交互闭环、AI Harness 与五道工控护栏** | [`docs/platform/workflows-and-guardrails.md`](./docs/platform/workflows-and-guardrails.md) | Token 免登接管、DeepSeek SSE 思维链工作台、7 项受控微调与四态物理回执、3D↔2D↔告警跳转闭环 |
| **四角色 × 九大菜单驾驶舱权限矩阵** | [`docs/platform/access.md`](./docs/platform/access.md) | `tenant / manager / operator / viewer` 角色推导、九大菜单 `full/readonly/hidden` 矩阵、`allowEnergyControl` 与只读门控 |
| **本地直连腾讯云联调、19 套契约测试与受管发版** | [`docs/platform/operations.md`](./docs/platform/operations.md) | `:5173` 联调、19 个 Vitest 契约测试集、`deploy-ngx.mjs` + `ngx_release.py` 排他锁与双历史包保留回滚 |
| **协同后端 API、数据库扩展表与计量/计费算法** | [`../iot-rule-engine/docs/README.md`](../iot-rule-engine/docs/README.md) | 后端 75 个 Controller、四维正交拓扑、12-bit `dq_flag`、三级费率继承与四态账单真源 |

## 2. 常用开发、测试与构建速查

```bash
# 1. 启动本地 http://localhost:5173 并直连腾讯云 https://43.143.117.44 API/WebSocket
bash scripts/dev-local.sh

# 2. 运行全套 Vitest 架构与安全护栏契约测试（提交/发版前必跑）
pnpm --dir apps/web exec vitest run

# 3. 生产构建（强制确保静态资源前缀为 /ngx/assets/*）
VITE_ASSET_BASE="" pnpm --dir apps/web build

# 4. 受管发布至腾讯云 /ngx/ 静态容器（排他锁 + 验收后双回滚包轮转，零后端重启）
node scripts/deploy-ngx.mjs --apply
```

## 3. 绝对不可触碰的六条底线

1. **禁止修改 `apps/web/vite.config.ts`** 与后端 `../iot-rule-engine/guard-server/guard-core`。
2. **三维引擎单一真源与 `engineRev` 双锁同步**：只允许改 `apps/web/public/twin-visual-v3.html` 与 `twin-api-bridge-v3.js`，改后必须同步递增 `Original3dVisualHost.tsx` 的 `engineRev` 与 HTML 内 `twin-api-bridge-v3.js?_v=`（当前基线 `20261220v131`）。
3. **保护母本包 SHA-256 完整性**：严禁随意手改 `apps/web/public/template-packs/**` 下的文件而不执行三路 SHA-256 清单对齐，否则母本契约单测会直接阻断。
4. **全站零裸 RPC 与只读角色硬封锁**：严禁请求 `/api/plugins/rpc/*`；一切设备启停、连续微调与 AI 处方批准必须走后端五道护栏接口，`viewer` 只读观察员与总览只读态禁用一切写入口。
5. **2D Tailwind `px` 固化与 `@source` 边界**：严禁把 2D 组态主题的 `px` 变量改回 `rem`（防缩小 18.75%）；`features/hmi-editor` 以外共享组件需同步 `ngx-inspector.css` 或 `@source`。
6. **全平台统一术语与列表交互规范**：用户可见文案统一使用 **企业、项目、项目空间**（禁称租户、客户、场站、开户）；所有列表页遵守全宽无留白、单层滚动、淡蓝色表头（`#F0F5FF`）与整行点击触发高频主操作规范。
