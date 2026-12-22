# 场景数据 Schema、实时遥测适配与母本包契约

[返回知识库索引](README.md) · [docs 总览](../README.md) · [架构基线](../../PLATFORM-ARCHITECTURE.md) · [模块与路由](modules-and-routes.md) · [流程与护栏](workflows-and-guardrails.md) · [后端数据模型](../../../iot-rule-engine/docs/platform/data-model.md)

本手册定义 `3d-ngx` 与协同后端 `guard-server` 之间的 **场景持久化结构、实时遥测与 `$stateEntity` 动态绑定协议、GLB `extras.hmi` 自动解析、腾讯云 COS 静态大模型加载** 以及 **三维母本包三路 SHA-256 完整性契约**。

## 1. 全平台术语与跨端稳定绑定键

1. **用户可见术语红线**：所有 HUD 卡片、九大菜单面板、配置抽屉、告警横幅与提示文案统一使用 **企业**（底层 `Tenant`）、**项目**（底层 `Customer`）、**项目空间**（底层 `Asset(type="场站")`），严禁展示“租户、客户、场站、开户”。
2. **跨场景稳定绑定三元组**：三维构件、二维 SCADA 图元、告警跳转、运维工单与控制轨迹统一使用 **`siteId + deviceId + 标准测点键（standardKey）`** 绑定（叠加 `topologyId`、图元 ID 与时间窗），**严禁依赖项目名称、设备显示名（`label`）或跨环境写死的固定 UUID 做硬编码匹配**。
3. **诚实数据与分级新鲜度展示**：未装表（`UNMETERED`）、网关离线、采集过期与真实零值（`0.0`）必须在 UI 上严格区分；未接入表计或槽位无实测数据时如实展示 `—`，**严禁编造随机数或伪造正弦曲线充数**。

## 2. 场景 Schema 与数据适配层架构（`packages/*`）

### 2.1 `packages/scene-schema`（Zod 强类型场景契约，`SCHEMA_VERSION = "1.0.0"`）
- **`transformSchema`**：三维实体 `[x, y, z]` 坐标、旋转与缩放向量校验。
- **`telemetryMappingSchema`**：字段（`field`）→ 平台标准遥测键（`telemetryKey`）→ 中文标签、单位与展示形态（`number | boolean | text`）。
- **`statusMappingSchema`**：基于遥测比较算子（`eq/gt/gte/lt/lte`）驱动四态视觉反馈（`normal | warning | alarm | offline`）。
- **`actionMappingSchema`**：绑定图元交互动作、骨骼动画剪辑（`clip`）与受控命令参数（`commandId / commandParams`，严禁直绑裸 RPC）。
- **`deviceBindingSchema`**：连接场景图元 `sceneEntityId` 与平台真实 `deviceId`。

### 2.2 `packages/data-adapter`（Guard 平台通信、WS 订阅与提案预览）
核心入口位于 [`packages/data-adapter/src/`](../../packages/data-adapter/src/)：
- **`GuardClient` & `GuardServerProvider`**（`guard-client.ts`、`guard-provider.ts`、`guard-session.ts`）：统一管理 JWT `X-Authorization` 请求头、自动刷新令牌（`platform-token-refresh.ts`）与后端 `/api/energy/*`、`/api/auth/user` 通信；开发离线演示可切换 `MockDataProvider`。
- **实时 WebSocket 遥测总线**（`ws-telemetry.ts`）：复用 ThingsBoard `/api/ws`（`ENTITY_DATA` 订阅真实设备/资产 UUID 的 `LATEST_TELEMETRY` 与 `SERVER_SCOPE` 属性），断线自动重连并向 2D 画布（`useHmiLiveTelemetry`）与 3D 桥接层分发增量帧。
- **拓扑与场景持久化客户端**（`topology-client.ts`、`scene-storage.ts`、`scene-jump-adapter.ts`）：
  - 对接后端 `EnergyTopologyController`（`/api/energy/topologies`、`/views`、`/scope-options`、`/topology-assets`）与 `EnergyTwinRuntimeController`（`/api/energy/topologies/{topologyId}/twin-state`、`/hit-volumes`、`/shares`）；
  - 管理 3D 园区总览 ➔ 单栋楼宇/地下机房 3D ➔ 2D 工艺水路图的上下文无损跳转与返回栈。
- **绑定归一化与画面模板校验**（`binding-normalize.ts`、[`screen-templates/README.md`](../../packages/data-adapter/src/screen-templates/README.md)）：统一清洗历史别名与 `EntityId` 结构，校验导入的画面对接 JSON `kind` 与槽位契约。
- **AI 在线布局提案只读预检**（`layout-proposal.ts`）：`examineLayoutProposal` 仅计算差异预览与风险提示（`ProposalIssue`），必须经人工确认后才落盘保存。

### 2.3 `packages/engine-adapter`（CAD GLB `extras.hmi` 语义提取）
- [`parse-hmi-glb.ts`](../../packages/engine-adapter/src/parse-hmi-glb.ts) 直接解析二进制 `.glb` 的 JSON Chunk（`glb-json.ts`），提取建模阶段写入节点 `extras.hmi` 的设备编码与供回水管线标识，通过 `formatHmiDeviceName` / `formatHmiPipeName` 归一为平台标准命名，实现导入模型即自动生成候选测点绑定槽位。

## 3. `$stateEntity` 动态子资产发现与 23 标准槽位协议（`twin-api-bridge-v3.js`）

在三维园区与医院/工业冷热源总览大屏中，周边「左 3 + 右 2」统计卡片严禁写死设备 ID：
1. **空间级实时汇总（`$stateEntity`）**：桥接层将当前激活项目空间（`Asset(type="场站")`）设为 `$stateEntity`，直接订阅后端 `AssetRollupMaterializer` 每 3 秒物化在空间资产上的标准汇总指标（今日电量、总有功功率、供热功率、实时 SCOP、室外环温等）及 `/api/energy/comprehensive`、`/api/energy/scope-summary`。
2. **动态子空间发现（`Contains` / `LocatedIn`）**：沿关系图自动枚举项目空间下辖的楼栋、车间或冷热源机房以及右侧面板 **23 个标准业务槽位**，切换项目空间时零代码自动重绑。
3. **天骄停机态防误报门控**：当热泵/冷机处于正常关机备机态（`unit_switch == 0`）时，外机静态状态码（如等级 `2`）统一门控展示为 `idle / 已停机` 灰色待机铭牌，**严禁在正常停机备机时误亮红色故障告警牌**（由契约测试 `tianjiao-stopped-fault-and-manual.test.ts` 锁死）。

## 4. 三维资产加载（COS 静态加速）与母本包三路 SHA-256 治理

### 4.1 大体积 3DGS / GLB 云端分发
- 大体积 `.glb` 几何模型与 `.splat` / PlayCanvas `LCC2` 高斯泼溅实景资产通过 [`scripts/sync-cos-assets.mjs`](../../scripts/sync-cos-assets.mjs) 同步至腾讯云 COS（桶 `nygl-1319210296`），运行态经后端 `EnergyCosStaticAssetController`（`/api/noauth/energy/cos-static/*`）或同源 `/models/` 静态网关按租户授权加载。
- 3DGS 实景依赖 `/api/energy/topologies/{topologyId}/hit-volumes` 透明碰撞体实现楼宇与设备拾取；纯 GLB 场景支持构件级 Mesh 射线拾取与管线着色（默认供水红 `#C8312C`、回水蓝 `#3E7CA6`，电动阀执行器黄 `#E3B23C` 保持原色）。

### 4.2 标准场景母本包（`apps/web/public/template-packs/`）三路 SHA-256 锁
仓库内置三套企业级母本包：`tpl-chiller-unit`（风冷热泵冷热源机房）、`tpl-industrial-park-campus`（通用工业园区总览）、`tpl-sx5h-campus`（医院院区与地下冷热源双层联动）。
- 每套母本包均含 `manifest.json`、`binding-plan.json`、`SKILL.md`、`GOVERNANCE-权限与开发边界.md` 及预览资源，且 **Git 本地模板包、构建产物与平台数据库模板资产执行三路 SHA-256 摘要强校验**。
- **修改禁区**：严禁手工编辑 `public/template-packs/**` 内任何单文件（含 `.md`）而不通过母本导出/同步脚本更新 `manifest.json` 的 SHA-256，否则契约单测会立即报错阻断发布。
