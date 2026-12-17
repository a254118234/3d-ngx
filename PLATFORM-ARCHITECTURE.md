# 智慧能源数字孪生与智控平台 · 前端与全栈架构知识库（3d-ngx）

> **版本基线**：2026-12（独立前端主仓 `/Users/cuijinlong/Documents/workspace/3d-ngx`，GitHub `a254118234/3d-ngx`）  
> **协同后端主仓**：`/Users/cuijinlong/Documents/workspace/iot-rule-engine`（线上腾讯云接口 `https://43.143.117.44`）  
> **当前 3D 引擎版本锁**：`engineRev = "20261214v59"`（`Original3dVisualHost.tsx` 与 `public/twin-visual-v3.html` 严格 1:1 同步）

## 1. 仓库定位与目录结构

`3d-ngx` 是平台的统一前端运行态与可视化组态工坊，整合了 **三维数字孪生引擎、二维 SCADA 工艺组态编辑器、九大业务菜单企业驾驶舱、平台级可插拔 DeepSeek AI Harness 工作台**。

```
3d-ngx/
├── apps/web/
│   ├── public/
│   │   ├── twin-visual-v3.html         # 3D WebGL2/PlayCanvas 单一渲染与周边卡片引擎
│   │   ├── twin-api-bridge-v3.js       # 平台实测 API 桥接、$stateEntity 归一化与鉴权透传
│   │   ├── template-packs/             # 标准工业园区与医院三维场景母本包
│   │   ├── sites/ & models/ & docs/    # 运行态静态 2D 图元、3D 模型与设备手册资源
│   └── src/
│       ├── auth/                       # URL 令牌接管、角色解析与客户场站作用域隔离
│       ├── features/scene-runtime/     # Original3dVisualHost (3D 宿主与 postMessage 总线)
│       ├── features/cockpit/           # 九大菜单驾驶舱 HUD + DeepSeek AI Verbose 工作台
│       ├── features/hmi-editor/        # 2D SCADA 工艺组态编辑器与运行态视图
│       └── contracts/                  # Vitest 核心架构与端到端契约测试集
├── packages/
│   ├── hmi-core/                       # 2D 组态画布、图元渲染与导出内核
│   ├── data-adapter/                   # Guard 平台客户端与 Provider 抽象
│   ├── engine-adapter/                 # GLB extras.hmi 解析与测点自动绑定
│   ├── scene-schema/ & shared-types/   # Zod 场景 Schema 与公共类型定义
├── scripts/
│   ├── dev-local.sh                    # 本地 :5173 秒级启动并直连腾讯云 API/WS 调试
│   ├── deploy-ngx.mjs                  # 生产环境 /ngx/ 一键灰度校验、发布与秒级回滚
│   └── sync-cos-assets.mjs             # 腾讯云 COS (nygl-1319210296) 静态资产同步
└── restart-5173.sh                     # 清理残留端口与缓存并重启本地 :5173 联调服务
```

## 2. 不可违背的五条工程红线

1. **严禁修改 `apps/web/vite.config.ts`** 与后端 `../iot-rule-engine/guard-server/guard-core`。生产编译固定使用 `VITE_ASSET_BASE="" pnpm --dir apps/web build`，确保 `dist/index.html` 引用路径为 `/ngx/assets/*`。
2. **3D 引擎版本锁同步**：凡改动 `public/twin-visual-v3.html` 或 `public/twin-api-bridge-v3.js`，必须同步更新 `Original3dVisualHost.tsx` 中的 `engineRev` 与 `twin-visual-v3.html` 中的 `twin-api-bridge-v3.js?_v=` 参数。
3. **零裸 RPC 下发**：严禁从前端直接请求 `/api/plugins/rpc/oneway/*` 或 `/twoway/*`；所有调参与处方执行必须走 `/api/energy/hvac/*`、`/api/energy/control/*` 或 `/api/energy/ai-harness/prescriptions/{id}/approve` 五道护栏受控接口，且 `viewer` / 只读总览态必须完全禁用写操作按钮。
4. **2D Tailwind 像素固化保护**：严禁将 2D 编辑器主题层固化为 `px` 的 `--spacing` / `--text-*` 变量改回 `rem`，防止受 3D 根字号影响缩水 18.75%。
5. **配置驱动与实测诚实展示**：通过 `$stateEntity` 与 `Contains` 动态发现子楼栋/车间及 23 个标准测点槽位；未接入表计时如实显示 `—`，严禁编造随机假数据。

## 3. 核心业务模块能力沉淀

### 3.1 3D 大屏极简自适应「左 3 + 右 2」环绕看板
- **自适应全屏几何**：两侧栏宽度采用 `--ngx-hud-col-w: clamp(382px, 24vw, 492px)`，高度自 `top: 74px` 至 `bottom: 14px` 全屏自适应撑满；运行态隐藏「设备名录」及卡片头部「配槽位 / 口径」按钮。
- **左侧三卡**：`能效节能`（`SCOP` + `节能率` 双表盘 + `累计节电`）、`运行监控`（`总功率` + `负荷率` 双弧形表 + 四宫格工况 + `详情 ↗`）、`近7日能耗`。
- **右侧双卡**：`用能监测 / 用电监测`（日/月/年 9 槽位对比）+ 全高常驻自回归流式 `AI 巡检`（`感知 · 工况 · 诊断 · 推演 · 策略` 五节点 + 逐字流式 `推演` / `建议`，默认手动单次触发零静默消耗，支持 `window.__NGX_AI_PATROL_AUTO_INTERVAL_MS` 或场站属性 `aiPatrolAutoIntervalMin` 上线切换定时自动巡检）。

### 3.2 DeepSeek Energy AI Harness 伴随工作台
- 组件位于 `src/features/cockpit/CockpitAiHarnessWorkbench.tsx`，对接后端 `/api/energy/ai-harness/*` 及 ThingsBoard `AiModelService`（`deepseek-reasoner` / `deepseek-chat`）。
- 原生支持 `stream: true` SSE 思维链（`delta.reasoning_content`）逐字流式渲染、同轮多跳 `reasoning_content` 回传、四大可插拔业务插件并行调用、Verbose 五页签算子检查器、三维镜头飞跃定位与五道护栏处方审批闭环。

## 4. 本地联调腾讯云、测试与发布 SOP

```bash
cd /Users/cuijinlong/Documents/workspace/3d-ngx

# 1. 本地启动 :5173 并直连腾讯云 https://43.143.117.44 实时接口与 WebSocket
bash scripts/dev-local.sh
# 或强制清理端口缓存重启：
bash restart-5173.sh

# 2. 运行核心契约测试集
pnpm --dir apps/web exec vitest run

# 3. 生产离线构建并一键发布至腾讯云 /ngx/ 容器（零后端重启）
VITE_ASSET_BASE="" pnpm --dir apps/web build
node scripts/deploy-ngx.mjs --apply
```
