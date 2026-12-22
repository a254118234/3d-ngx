# 五大核心交互闭环流程、DeepSeek AI Harness 与五道工控护栏

[返回知识库索引](README.md) · [docs 总览](../README.md) · [数据与绑定](data-and-binding.md) · [模块与路由](modules-and-routes.md) · [权限矩阵](access.md) · [后端流程与算法](../../../iot-rule-engine/docs/platform/workflows-and-algorithms.md)

本手册定义 `3d-ngx` 从“免登会话接管”到“三维/二维场景运行、DeepSeek 流式智控对话、五道安全护栏远程调参与跨屏告警闭环”的 **5 条核心业务工作流** 及前端安全不变量。

## 1. 流程一：主站免登跳转与三级会话接管（`adopt-session-from-url.ts`）

从 Angular 主门户点击「组态大屏」进入 `/ngx/`（或本地 `:5173` 跨端口调试）时，前端按以下安全优先级接管身份并解析四角色权限画像：

```text
进入 /ngx/* 页面 (adoptSessionFromUrl)
  ├─ 优先级 1：URL query (?accessToken=&refreshToken=，仅本地 :5173 跨端口联调用)
  │     └─ ★ 先调用 history.replaceState 抹净地址栏 Token，再发起任何网络请求！
  ├─ 优先级 2：URL hash (#accessToken=&refreshToken=，Token 不上 HTTP 请求行)
  │     └─ ★ 先抹净地址栏 hash，再发起任何网络请求！
  └─ 优先级 3：同源 localStorage (jwt_token / refresh_token，生产同源免 URL 传参直读)
        │
        ▼
  调用 GET /api/auth/user + GET /api/energy/visible-sites
        └─ 推导 AdoptedEnergyRoleProfile: { energyRole, allowEnergyControl, restricted, visibleSiteIds }
           并通过 3d-visual-role-updated postMessage 实时同步至 3D iframe 引擎
```

## 2. 流程二：母本包派生 ➔ 3D/2D 绑定 ➔ 运行态实时渲染

1. **企业母本实例化（`/ngx/templates` → `/ngx/customers/:customerId/scenes`）**：
   - 企业管理员从三套标准母本包（`tpl-chiller-unit` 冷热源机房、`tpl-industrial-park-campus` 工业园区、`tpl-sx5h-campus` 医院双层院区）一键派生新项目场景，自动继承三维相机、照明参数、HUD 卡片骨架与 23 个标准测点槽位定义。
2. **场景与图元绑定（`/ngx/studio/editor/:sceneId` & `/ngx/studio/hmi/:hmiId`）**：
   - 3D 侧通过 `@idt/engine-adapter` 解析 `.glb` 的 `extras.hmi` 或配置 3DGS `hit-volumes` 包围盒；2D 侧在 `PlatformDataBindingSection` 选择当前项目空间下的真实设备与 `standardKey`；
   - 保存后同步写入后端 `/api/energy/topologies` 与 `/twin-state`。
3. **运行态「左 3 + 右 2」环绕大屏与 2D 工艺图联动（`/ngx/digital-twin/runtime/:sceneId`）**：
   - 3D 桥接层订阅空间 `$stateEntity`（每 3 秒物化汇总）与设备级 `/api/ws` 实时流；运行态自动隐藏「设备名录」与「配槽位」编辑入口；
   - 点击三维楼栋热区或机房主机铭牌，支持平滑下钻地下冷热源机房 3D 场景或直达对应 2D 水路工艺图（`/ngx/digital-twin/hmi/:hmiId`）。

## 3. 流程三：DeepSeek Energy AI Harness 流式思维链工作台

位于 [`CockpitAiHarnessWorkbench.tsx`](../../apps/web/src/features/cockpit/CockpitAiHarnessWorkbench.tsx)（对应驾驶舱 `AI智控 ➔ DeepSeek 智控对话` 及右侧伴随抽屉，由 `ai-harness-verbose-workbench.test.ts` 守护）：

1. **SSE 原生思维链流式展示**：对接 `POST /api/energy/ai-harness/sessions/{sessionId}/stream`，逐字实时渲染 `deepseek-reasoner` 的推理思考链（`delta.reasoning_content`）与最终诊断结论，同轮多跳工具调用保持 `reasoning_content` 完整上下文回传。
2. **Verbose 五页签确定性算子检查器**：透明展示后端 5 大确定性技能插件（拓扑遥测、巡检健康、预测账单、告警治理、受控处方）的真实输入参数、原始返回摘要、测点时间戳与耗时，严格区分「实测算子证据」与「大模型分析建议」。
3. **三维空间联动与处方闭环**：AI 诊断结果携带目标 `deviceId / siteId` 时，支持一键发送 `3d-visual-scene-cmd` 驱动三维镜头飞跃（Fly-To）定位故障机组并高亮；生成的调控处方卡片在工作台内走审批与五道护栏核验，**必须根据后端返回的物理 `execution_receipt` 区分已确认执行、待现场执行（`planned_offline`）或护栏拒绝，严禁仅凭点击批准直接展示“已执行”**。

## 4. 流程四：2D/3D 右侧检查器受控调参、启停与五道工控护栏

前端所有设备控制入口（2D `HmiRuntimeActionHost.tsx`、3D 设备检查器抽屉、九大菜单 `AI智控` 面板）严格遵守 **零裸 RPC 铁律**（由 `control-guardrail-and-live.test.ts` 与 `controlled-tuning-inspector.test.ts` 强制锁死）：

```text
用户点击设备打开右侧受控检查器
  ├─ 1. 前置门控：若 energyRole === "viewer" 或处于全域总览只读态，或 !canControlEquipment(role, allowEnergyControl)
  │     └─ 禁用全部启停开关、设定值滑块、提交按钮与快捷键，仅展示实时遥测与原厂手册
  ├─ 2. 白名单边界加载：GET /api/energy/control/tuning-specs
  │     └─ 获取 7 项受控连续调节参数白名单的物理安全上下界 [safeMin, safeMax] 与单步最大步幅 ±maxStepDelta
  ├─ 3. 受控指令提交（严禁请求 /api/plugins/rpc/*）：
  │     ├─ 二值启停 ──► POST /api/energy/control/switch (受项目 ALLOW_REMOTE_SWITCH 与 15min 防短周期锁约束)
  │     └─ 连续微调 ──► POST /api/energy/control/tune   (供水设定温度、水泵变频 >=25Hz、电动阀开度等)
  └─ 4. 四态物理回执轮询：GET /api/energy/control/receipt?commandId=...
        └─ 真实呈现 accepted ➔ transitioning ➔ confirmed / timeout_unchanged / unverifiable / planned_offline
           （超时无新回读或离线归档必须如实提示人工复核，绝不伪造成功绿标）
```

## 5. 流程五：告警 ➔ 3D 定位 ➔ 2D 水路 ➔ 运维工单无损闭环

1. 在驾驶舱 `告警管理`（`active` 实时未闭环告警）点击某条主机或水路告警行：
   - **定位 3D**：自动切换至目标项目空间并驱动三维镜头聚焦故障楼栋与设备铭牌；
   - **穿透 2D 水路**：一键打开关联 2D 工艺组态图，同屏核对供回水温差、流量、水泵频率、阀门开度与采样时间戳；
   - **转工单与返回**：关联查看或派发运维工单（`/api/energy/work-orders`）及 `日志 ➔ 受控指令与护栏轨迹`（`energy_control_trajectory`）；点击返回按钮（由 `hmi-drawer-handoff-and-back-nav.test.ts` 守护）精确回到原告警列表与原筛选上下文。
2. **告警与巡检文案呈现一致性**：列表行采用单行省略（点击看全文，不显示 `?` 问号），详情面板完整展示业务原因与处理建议并保留 `TechHelpIcon`（`?` 悬停查看技术机理与恢复判据），严禁出现 `【白话】/【技术】` 前缀标签。
