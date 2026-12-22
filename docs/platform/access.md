# 四角色权限画像、九大菜单驾驶舱矩阵与只读隔离

[返回知识库索引](README.md) · [docs 总览](../README.md) · [架构基线](../../PLATFORM-ARCHITECTURE.md) · [模块与路由](modules-and-routes.md) · [流程与护栏](workflows-and-guardrails.md) · [协同后端身份与范围](../../../iot-rule-engine/docs/platform/access.md)

本手册固化 `3d-ngx` 的 **四类业务角色推导规则**、**九大业务菜单 × 36 个二级页签的访问权限矩阵**、**五项细粒度高危操作谓词** 以及 **只读观察员与总览态硬封锁规范**。代码唯一真源位于 [`adopt-session-from-url.ts`](../../apps/web/src/auth/adopt-session-from-url.ts) 与 [`cockpit-role.ts`](../../apps/web/src/features/cockpit/cockpit-role.ts)。

## 1. 四类业务角色（`EnergyBusinessRole`）推导规则

前端根据后端 `/api/auth/user` 返回的 `authority`、`additionalInfo.{energyRole, allowEnergyControl}` 以及 `/api/energy/visible-sites` 返回的 `restricted` 标志推导四角色：

| 前端角色标识 | 标准界面称谓 (`formatCockpitRoleLabel`) | 底层映射条件 | 项目空间范围 (`visibleSiteIds`) |
| :--- | :--- | :--- | :--- |
| `tenant` | **企业管理员** | `authority` 为 `TENANT_ADMIN` 或 `SYS_ADMIN` | `null`（全企业可见，支持按项目下钻） |
| `manager` | **项目能源主管** | `CUSTOMER_USER`，显式 `energyRole="manager"`（或未受限主账号且 `allowEnergyControl !== false`） | 所属项目全部已授权项目空间 |
| `operator` | **项目空间值班员** | `CUSTOMER_USER`，显式 `energyRole="operator"`（或 `restricted=true` 子空间受限账号且允许远控） | 严格限定在获授的 `visibleSiteIds` 白名单内 |
| `viewer` | **只读观察员** | `CUSTOMER_USER`，`energyRole` 含 `"viewer"/观察/只读`，或 `allowEnergyControl === false` | 严格限定在获授项目/空间内，且 `allowEnergyControl` 强制置为 `false` |

## 2. 九大业务菜单 × 二级页签 × 四角色访问矩阵（`cockpit-role.ts`）

顶栏驾驶舱（`CockpitBigScreenHud.tsx`）采用左五右四对称布局（`full` = 可见可操作；`readonly` = 可见只读禁写；`hidden` = 菜单隐藏且直达路由拦截）：

| 菜单键 (`CockpitMenuKey`) | 顶栏位置与名称 | 下辖二级页签（共 36 项） | `tenant` (企业管理员) | `manager` (项目主管) | `operator` (空间值班员) | `viewer` (只读观察员) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `home` | 左 1 · **首页** | 全域三维实景、运行与能效速览 | `full` | `full` | `full` | `readonly` |
| `monitor` | 左 2 · **运行监控** | 冷热源与暖通、空压与蒸汽热力、变配电与表计、产线与工艺动力、环境与传感、全部设备 | `full` | `full`* | `full`* | `readonly` |
| `ai` | 左 3 · **AI智控** | AI巡检与处方工单、DeepSeek 智控对话、四态控制权与急停、24h分时电价沙箱、Shadow影子账本 | `full` | `full`* | `full`* | `readonly` |
| `energy` | 左 4 · **能耗能效** | 能耗总览、分项与区域能耗、峰谷与需量分析、能效与15min体检、主站专业看板 | `full` | `full` | `full` | `readonly` |
| `alarm` | 左 5 · **告警管理** | 实时未闭环告警、历史与已恢复告警、告警越限规则 | `full` | `full` | `full`（规则只读） | `readonly` |
| `emc` | 右 1 · **EMC节能** | 基线与Shadow核验、IPMVP节能量测算、需量优化(容改需)、用能账单与结算 | `full` | `full` | `readonly` | `readonly` |
| `config` | 右 2 · **参数配置** | 控制白名单(7项)、项目空间策略与电价、报表自动推送、主站物模型与档案 | `full` | `readonly` | `readonly` | **`hidden`** |
| `log` | 右 3 · **日志** | 受控指令与护栏轨迹、工况与链路事件、平台操作审计日志、告警处置日志、报表推送日志 | `full` | `full` | `full` | `readonly` |
| `user` | 右 4 · **账号管理** | 成员与远控授权、四角色权限矩阵、可见项目空间范围 | `full` | `full` | **`hidden`** | **`hidden`** |

> \* 注：`manager` 与 `operator` 在 `monitor` 和 `ai` 下的远程设备启停/调参能力同时受 `allowEnergyControl` 字段与项目级 `ALLOW_REMOTE_SWITCH` 总开关双重约束；当 `allowEnergyControl === false` 时自动降级为 `readonly`。

## 3. 五项高危动作级权限谓词与路由守卫

1. **场景编辑与母本管理路由守卫（`<RequireTenant>`）**：`/ngx/customers`、`/ngx/templates`、`/ngx/customers/:customerId/scenes`、`/ngx/studio/editor/:sceneId`、`/ngx/studio/hmi/:hmiId`、`/ngx/settings` **仅限 `tenant`（企业/系统管理员）访问**；项目角色直达上述 URL 会被自动导回其获授运行态大屏。
2. **五项核心业务动作门禁（前后端双重核验）**：
   - `canDismissOrVerifyPrescription(role)`：**仅 `tenant` 为 `true`**（AI 巡检处方的「驳回」与「M&V 节能核验」严禁项目侧自行操作）；
   - `canEditSiteParameters(role)`：**仅 `tenant` 为 `true`**（修改 7 项受控参数白名单、项目空间四态控制权策略与电价绑定）；
   - `canControlEquipment(role, allowEnergyControl)`：`tenant` 为 `true`，`viewer` 恒为 `false`，`manager / operator` 取决于 `Boolean(allowEnergyControl)`；
   - `canManageTeamMembers(role)`：仅 `tenant` 与 `manager` 为 `true`；
   - `canManageAlarmRules(role)`：项目侧由 `manager` 管理项目告警越限规则（企业侧在主门户统一治理企业级策略）。

## 4. 只读观察员（`viewer`）与全域总览只读态硬封锁清单

验收只读权限时（对应契约测试 `cockpit-nine-menus.test.ts` 与 `control-guardrail-and-live.test.ts`），必须确认以下 **全部入口均已禁用或隐藏**：
- 顶栏隐藏 `参数配置` 与 `账号管理` 两个菜单项，且手工输入 `/ngx/cockpit/config` 或 `/ngx/cockpit/user` 不得泄露管理控件；
- 3D 大屏与 2D 组态运行态点击设备打开右侧检查器时，**所有启停按钮、温度/频率/阀位调节滑块、保存绑定按钮及键盘快捷控制键全部禁用**（但保留查看实时曲线、历史工况与原厂 PDF 手册的只读能力）；
- DeepSeek AI Harness 工作台中禁止触发「批准并下发处方」写操作；
- 告警列表隐藏「确认 / 清除 / 规则新建编辑」写按钮，仅保留行点击定位 3D/2D 现场视图。
