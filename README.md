# 3D-NGX · 智慧能源三维数字孪生、二维组态与 AI 智控驾驶舱主仓

本仓库（`3d-ngx`，生产部署子路径 `/ngx/`）基于 **React 19 + TypeScript + Vite 8 + WebGL2 / PlayCanvas** 构建，承载智慧能源管理平台的 **3DGS / GLB 三维园区与机房数字孪生运行态、2D SCADA 工艺组态编辑器与运行态、九大业务菜单驾驶舱及可插拔 DeepSeek Energy AI Harness 流式工作台**。

同级协同后端与 Angular 管理主门户仓库位于 **`../iot-rule-engine`**（承载 ThingsBoard 4.4 底座、75 个能源 REST 控制器、计量出账与五道工控安全护栏）。

## 标准分层知识库入口（面向任意 AI 模型与研发工程师）

| 文档入口 | 角色定位 | 核心承载内容 |
| :--- | :--- | :--- |
| **[`AGENTS.md`](./AGENTS.md)** / **[`CLAUDE.md`](./CLAUDE.md)** | AI 智能体首读红线 | 禁改 `vite.config.ts`、`engineRev` 双锁（`20261220v131`）、零裸 RPC、2D `px` 固化、`企业/项目/项目空间` 术语与淡蓝表头规范 |
| **[`PLATFORM-ARCHITECTURE.md`](./PLATFORM-ARCHITECTURE.md)** | 唯一权威架构基线 | 快速定位矩阵、Monorepo 目录全景、五条底线、3D「左3+右2」大屏与 AI Harness 核心架构 |
| **[`docs/README.md`](./docs/README.md)** | 全仓知识库总门户 | `docs/` 分层目录结构、子包就近手册、内置 `.agents/skills/` 技能包与跨仓后端文档导航 |
| **[`docs/platform/data-and-binding.md`](./docs/platform/data-and-binding.md)** | 数据与测点绑定真源 | Zod `scene-schema`、`@idt/data-adapter` WS 实时订阅、`$stateEntity` + 23 槽位动态归一化、母本包三路 SHA-256 保护契约 |
| **[`docs/platform/modules-and-routes.md`](./docs/platform/modules-and-routes.md)** | 模块、路由与 UI 规范 | 六大 `packages/*`、`/ngx/*` 全量路由与退役重定向、`Original3dVisualHost` `postMessage` 总线、GLB `!equipKey` 防叠牌、`38px NgxSelect` 检查器标准 |
| **[`docs/platform/workflows-and-guardrails.md`](./docs/platform/workflows-and-guardrails.md)** | 业务闭环与受控护栏 | Token 免登接管、DeepSeek SSE 思维链流式推演、7 项受控微调与四态回执、3D↔2D↔告警跳转闭环 |
| **[`docs/platform/access.md`](./docs/platform/access.md)** | 四角色 × 九菜单权限 | `tenant / manager / operator / viewer` 角色映射、九大菜单 `full/readonly/hidden` 矩阵与只读封锁细则 |
| **[`docs/platform/operations.md`](./docs/platform/operations.md)** | 联调、契约测试与发版 | 本地 `:5173` 直连腾讯云、19 套 Vitest 契约测试、`deploy-ngx.mjs` + `ngx_release.py` 排他锁发布与双历史包保留回滚 |

## 本地开发联调、契约测试与受管发布速查

```bash
cd /Users/cuijinlong/Documents/workspace/3d-ngx

# 1. 启动本地 http://localhost:5173 并直连腾讯云 https://43.143.117.44 接口与 WebSocket
bash scripts/dev-local.sh

# 2. 运行全量 19 套架构与安全护栏契约测试 + 生产编译
pnpm --dir apps/web exec vitest run
VITE_ASSET_BASE="" pnpm --dir apps/web build

# 3. 受管发布至腾讯云 /ngx/ 静态容器（零后端重启，验收后保留运行版 + 2 个独立回滚包）
node scripts/deploy-ngx.mjs --apply
```
