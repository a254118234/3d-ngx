# 智慧能源数字孪生与智控平台 · 前端与全栈架构知识库（3d-ngx）

> **版本基线**：2026-12（独立前端主仓 `/Users/cuijinlong/Documents/workspace/3d-ngx`，GitHub `a254118234/3d-ngx`）
> **协同后端主仓**：[`../iot-rule-engine`](../iot-rule-engine/PLATFORM-ARCHITECTURE.md)（线上腾讯云接口 `https://43.143.117.44` / `https://www.nyws.site` / `https://emc.guotai.work`）
> **当前 3D 引擎版本锁**：`engineRev = "20261220v131"`（`Original3dVisualHost.tsx` 与 `public/twin-visual-v3.html` 严格 1:1 同步）

## 快速定位

动手前先执行 `git status -sb` 确认位于 `main` 分支并保留现场未提交改动。先读 [研发红线](./AGENTS.md)，再按任务展开对应标准分册（全仓文档地图见 [`docs/README.md`](./docs/README.md)）：

| 当前任务 | 先读标准分册 | 关联契约测试 / 跨仓基线 |
| :--- | :--- | :--- |
| 首次接手仓库、了解文档分层与母本包保护区 | [docs 目录总览](docs/README.md) · [知识库总索引](docs/platform/README.md) | 全部 8 条研发红线 |
| 场景 JSON 结构、测点/图元绑定、WebSocket 订阅、母本包 | [数据模型与实时绑定](docs/platform/data-and-binding.md) | `generic-json-contract` · `sx5h-1to1-surrounding-stats` |
| 修改 `/ngx/*` 路由、3D 宿主/引擎、2D 组态编辑器、右侧检查器 UI | [模块、路由与引擎规范](docs/platform/modules-and-routes.md) | `inspector-select` · `tb-layout` · `demo-center-gsplat-scene` |
| 修改免登接管、AI Harness 流式对话、受控微调/启停、跨屏跳转 | [业务流程与受控护栏](docs/platform/workflows-and-guardrails.md) | `control-guardrail-and-live` · `ai-harness-verbose-workbench` |
| 核对四角色、九大菜单显隐、只读观察员禁用写操作 | [四角色 × 九大菜单权限](docs/platform/access.md) | `cockpit-nine-menus` · [后端身份与范围](../iot-rule-engine/docs/platform/access.md) |
| 本地 `:5173` 联调、跑契约测试、发布或回滚 `/ngx/`、同步 COS | [联调、测试与受管发布](docs/platform/operations.md) | `scripts/test_ngx_release.py` · [后端发布基线](../iot-rule-engine/PLATFORM-ARCHITECTURE.md#5-生产发布与回滚) |

## 1. 仓库定位与目录结构

`3d-ngx` 是平台的统一前端运行态与可视化组态工坊，整合了 **三维数字孪生引擎（PlayCanvas LCC2 3DGS + CAD GLB）、二维 SCADA 工艺组态编辑器、九大业务菜单企业/项目驾驶舱、平台级可插拔 DeepSeek AI Harness 工作台**。

```text
3d-ngx/
├── README.md / AGENTS.md / CLAUDE.md / PLATFORM-ARCHITECTURE.md  # 四大跨模型标准入口
├── docs/
│   ├── README.md                       # 知识库总门户与子包/技能包文档地图
│   ├── platform/                       # 【核心权威知识库】数据绑定/模块路由/流程护栏/权限/发布五册
│   ├── specs/                          # 画面模板与母本包开发规范导航
│   └── reviews/                        # 19 套契约测试与 CDP 浏览器验收门禁指南
├── apps/web/
│   ├── public/
│   │   ├── twin-visual-v3.html         # 3D WebGL2/PlayCanvas 单一渲染与周边卡片引擎
│   │   ├── twin-api-bridge-v3.js       # 平台实测 API 桥接、$stateEntity 归一化与鉴权透传
│   │   ├── template-packs/             # 标准机房/工业园区/医院三维场景母本包（三路 SHA-256 锁定）
│   │   └── sites/ & models/ & docs/    # 运行态静态 2D 图元、3D 模型与设备手册资源
│   └── src/
│       ├── auth/                       # URL/localStorage 令牌接管、四角色推导与项目空间范围隔离
│       ├── features/scene-runtime/     # Original3dVisualHost (3D 宿主与 postMessage 总线)
│       ├── features/cockpit/           # 九大菜单驾驶舱 HUD + DeepSeek AI Verbose 工作台
│       ├── features/hmi-editor/        # 2D SCADA 工艺组态编辑器与运行态动作宿主
│       ├── components/ngx-inspector-ui.tsx # 全站 38px NgxSelect 与深色玻璃配置检查器原语
│       └── contracts/                  # 19 套 Vitest 核心架构、安全护栏与 UI 契约测试集
├── packages/
│   ├── config/                         # 主题令牌、HUD 毛玻璃皮肤与 AntD 主题桥接
│   ├── hmi-core/                       # 2D 组态画布、图元动画、几何贴合与 PNG/GIF/MP4 导出内核
│   ├── data-adapter/                   # Guard 平台客户端、WS 遥测、画面模板校验与 AI 布局提案预览
│   ├── engine-adapter/                 # GLB extras.hmi 解析与设备/管线标准命名归一
│   ├── scene-schema/                   # Zod 场景 Schema (v1.0.0) 强类型校验
│   └── shared-types/                   # 资产、设备、2D HMI、3D Twin v2 公共 TypeScript 类型
├── scripts/
│   ├── dev-local.sh                    # 本地 :5173 秒级启动并直连腾讯云 API/WS 调试
│   ├── deploy-ngx.mjs & ngx_release.py # 生产环境 /ngx/ 排他锁校验、预压缩发布与双回滚包轮转
│   └── sync-cos-assets.mjs             # 腾讯云 COS (nygl-1319210296) 静态大模型资源同步
└── restart-5173.sh                     # 清理残留端口与缓存并重启本地 :5173 联调服务
```

## 2. 不可违背的五条工程红线

1. **严禁修改 `apps/web/vite.config.ts`** 与后端 `../iot-rule-engine/guard-server/guard-core`。生产编译固定使用 `VITE_ASSET_BASE="" pnpm --dir apps/web build`，确保 `dist/index.html` 引用路径为 `/ngx/assets/*`。
2. **3D 引擎版本锁同步**：凡改动 `public/twin-visual-v3.html` 或 `public/twin-api-bridge-v3.js`，必须同步更新 `Original3dVisualHost.tsx` 中的 `engineRev` 与 `twin-visual-v3.html` 中的 `twin-api-bridge-v3.js?_v=` 参数（当前 `20261220v131`）。
3. **零裸 RPC 下发与业务术语统一**：严禁从前端直接请求 `/api/plugins/rpc/oneway/*` 或 `/twoway/*`；所有调参与处方执行必须走 `/api/energy/control/{switch,tune}`、`/api/energy/hvac-sequence/*` 或 `/api/energy/ai-harness/prescriptions/{id}/approve` 五道护栏受控接口，`viewer` / 只读总览态必须完全禁用写操作按钮。用户可见文案统一使用 **企业、项目、项目空间**（禁称租户、客户、场站）。
4. **2D Tailwind 像素固化保护**：严禁将 2D 编辑器主题层固化为 `px` 的 `--spacing` / `--text-*` 变量改回 `rem`，防止受 3D 根字号影响缩水 18.75%。
5. **配置驱动与实测诚实展示**：通过 `$stateEntity` 与 `Contains` 动态发现子楼栋/车间及 23 个标准测点槽位；未接入表计时如实显示 `—`，严禁编造随机假数据。

## 3. 核心业务模块能力沉淀

### 3.1 3D 大屏极简自适应「左 3 + 右 2」环绕看板
- **自适应全屏几何**：两侧栏宽度采用 `--ngx-hud-col-w: clamp(382px, 24vw, 492px)`，高度自 `top: 74px` 至 `bottom: 14px` 全屏自适应撑满；运行态隐藏「设备名录」及卡片头部「配槽位 / 口径」按钮。
- **左侧三卡**：`能效节能`（`SCOP` + `节能率` 双表盘 + `累计节电`）、`运行监控`（`总功率` + `负荷率` 双弧形表 + 四宫格工况 + `详情 ↗`）、`近7日能耗`。
- **右侧双卡**：`用能监测 / 用电监测`（日/月/年 9 槽位对比）+ 全高常驻自回归流式 `AI 巡检`（`感知 · 工况 · 诊断 · 推演 · 策略` 五节点 + 逐字流式 `推演` / `建议`，默认手动单次触发零静默消耗，支持 `window.__NGX_AI_PATROL_AUTO_INTERVAL_MS` 或项目空间属性 `aiPatrolAutoIntervalMin` 切换定时自动巡检）。

### 3.2 DeepSeek Energy AI Harness 伴随工作台
- 组件位于 [`apps/web/src/features/cockpit/CockpitAiHarnessWorkbench.tsx`](apps/web/src/features/cockpit/CockpitAiHarnessWorkbench.tsx)，对接后端 `/api/energy/ai-harness/*` 及 ThingsBoard `AiModelService`（`deepseek-reasoner` / `deepseek-chat`）。
- 原生支持 `stream: true` SSE 思维链（`delta.reasoning_content`）逐字流式渲染、同轮多跳 `reasoning_content` 回传、可插拔确定性业务插件并行调用、Verbose 五页签算子检查器、三维镜头飞跃定位与五道护栏处方审批闭环。

## 4. 本地联调腾讯云、测试与发布 SOP

```bash
cd /Users/cuijinlong/Documents/workspace/3d-ngx

# 1. 本地启动 :5173 并直连腾讯云 https://43.143.117.44 实时接口与 WebSocket
bash scripts/dev-local.sh
# 或强制清理端口缓存重启：
bash restart-5173.sh

# 2. 运行全套 19 项核心契约测试集
pnpm --dir apps/web exec vitest run

# 3. 生产离线构建并受管发布至腾讯云 /ngx/ 容器（零后端重启 + 双回滚包保护）
VITE_ASSET_BASE="" pnpm --dir apps/web build
node scripts/deploy-ngx.mjs --apply
```
