# 3D-NGX 标准知识库总索引（AI 模型与开发者导航手册）

[返回 docs 总览](../README.md) · [前端架构基线](../../PLATFORM-ARCHITECTURE.md) · [研发红线](../../AGENTS.md) · [Claude 入口](../../CLAUDE.md) · [协同后端核心知识库](../../../iot-rule-engine/docs/platform/README.md)

本目录（`docs/platform/`）是 **`3d-ngx` 数字孪生与二维组态前端** 的唯一权威现行知识库，与协同后端 [`../iot-rule-engine/docs/platform/`](../../../iot-rule-engine/docs/platform/README.md) 采用完全对称的 **L0–L3 渐进式按需加载架构**。

## 1. 标准知识库分册矩阵（L0–L3）

| 层级 | 文档路径 | 适用时机 | 核心承载内容 |
| :--- | :--- | :--- | :--- |
| **L0 入口红线** | [`AGENTS.md`](../../AGENTS.md) / [`CLAUDE.md`](../../CLAUDE.md) | 每次会话必读 | 禁改 `vite.config.ts`、`engineRev` 双锁（`20261220v131`）、零裸 RPC、2D `px` 固化、`企业/项目/项目空间` 术语与淡蓝表头铁律 |
| **L1 架构基线** | [`PLATFORM-ARCHITECTURE.md`](../../PLATFORM-ARCHITECTURE.md) | 架构决策必读 | Monorepo 全景、3D 极简自适应「左 3 + 右 2」环绕大屏、DeepSeek Energy AI Harness 工作台与构建发布速查 |
| **L2 数据绑定** | [`docs/platform/data-and-binding.md`](data-and-binding.md) | 修改场景 JSON、测点绑定、WS 遥测、母本包时必读 | Zod `scene-schema` (v1.0.0)、`@idt/data-adapter` WS 订阅、`$stateEntity` + `Contains` 动态发现与 23 标准槽位、GLB `extras.hmi`、COS 静态桥接与母本包三路 SHA-256 契约 |
| **L2 模块路由** | [`docs/platform/modules-and-routes.md`](modules-and-routes.md) | 修改路由、3D 宿主/HTML、2D 编辑器、配置面板 UI 时必读 | 六大 `packages/*`、`/ngx/*` 全量路由与退役路径重定向、`Original3dVisualHost` 6 类 `postMessage` 协议、3DGS LCC2 与 GLB `!equipKey` 防叠牌、2D `hmi-core` 与 `38px NgxSelect` 检查器标准 |
| **L2 流程护栏** | [`docs/platform/workflows-and-guardrails.md`](workflows-and-guardrails.md) | 修改登录接管、AI 对话、设备调控、跨屏跳转时必读 | URL/localStorage 免登接管、DeepSeek SSE 思维链与五页签算子检查器、7 项受控连续微调与四态物理回执、天骄停机防误报门控、3D↔2D↔告警闭环跳转 |
| **L2 权限矩阵** | [`docs/platform/access.md`](access.md) | 修改角色推导、九大菜单显隐、只读门控时必读 | `tenant / manager / operator / viewer` 四角色推导、九大菜单 × 36 子页签访问矩阵、5 项动作级能力门禁与观察员全链路禁用写操作规则 |
| **L3 联调发版** | [`docs/platform/operations.md`](operations.md) | 本地联调、编写测试、发布 `/ngx/` 或同步 COS 时查阅 | 本地 `:5173` 直连腾讯云、19 套 Vitest 契约测试清单、CDP 浏览器验收、`deploy-ngx.mjs` + `ngx_release.py` `/srv/ngx` 排他锁发布与双历史包保留回滚 |

## 2. 知识库维护契约

1. 任何变更 **`engineRev`、`/ngx/*` 路由、九大菜单权限、`postMessage` 协议、受控下发链路或发布脚本** 的提交，必须同步更新对应的 `docs/platform/*.md` 分册。
2. 每次改 `twin-visual-v3.html` 或 `twin-api-bridge-v3.js` 后，先同步递增 `Original3dVisualHost.tsx` 的 `engineRev` 与 HTML 中的 `twin-api-bridge-v3.js?_v=`，再同步更新 `AGENTS.md` 与 `PLATFORM-ARCHITECTURE.md` 中的版本锁基线号，并跑通 `pnpm --dir apps/web exec vitest run`。
3. 严禁将服务器私钥、JWT Token、API Key 或真实客户商业敏感明细写入知识库文档。
