# Monorepo 模块设计、全量路由、3D/2D 引擎与检查器 UI 标准

[返回知识库索引](README.md) · [docs 总览](../README.md) · [数据与绑定](data-and-binding.md) · [流程与护栏](workflows-and-guardrails.md) · [权限矩阵](access.md)

本手册汇总 `3d-ngx` 的 **六大子包职责**、**`/ngx/*` 全量路由与退役入口治理**、**`Original3dVisualHost` ↔ `twin-visual-v3.html` 宿主通信协议与三维渲染避坑规范**、**2D SCADA 组态内核** 以及 **全站统一右侧配置检查器与光学图标比例标准（`ngx-inspector-ui-standard`）**。

## 1. Monorepo 六大 `packages/*` 与主应用模块划分

| 包名 / 目录 | 核心职责 | 关键导出与代码入口 |
| :--- | :--- | :--- |
| `apps/web` | React 19 主宿主 SPA（生产基址 `/ngx/`） | `src/app/app-routes.tsx`、`src/auth/`、`src/features/{scene-runtime,cockpit,hmi-editor,scene-editor,scene-widgets,alarm}`、`public/twin-visual-v3.html`、`public/twin-api-bridge-v3.js` |
| `@idt/config` (`packages/config`) | 主题色板、HUD 毛玻璃令牌与 AntD 主题桥接 | `themeTokens`、`ngxHudTokens`、`applyDocumentTheme`、`applyHudSkin` |
| `@idt/shared-types` (`packages/shared-types`) | 跨包零运行时依赖的公共 TypeScript 类型 | `asset.ts`、`device.ts`、`hmi.ts`、`scene.ts`、`provider.ts`、`twin-v2.ts` |
| `@idt/scene-schema` (`packages/scene-schema`) | Zod `1.0.0` 场景与测点/状态/动作映射校验 | `transformSchema`、`telemetryMappingSchema`、`statusMappingSchema`、`actionMappingSchema`、`deviceBindingSchema` |
| `@idt/engine-adapter` (`packages/engine-adapter`) | 二进制 GLB JSON Chunk 解析与 `extras.hmi` 归一 | `extractGlbJson`、`parseHmiGlb`、`formatHmiDeviceName`、`formatHmiPipeName` |
| `@idt/data-adapter` (`packages/data-adapter`) | Guard HTTP/WS 客户端、拓扑存储、画面模板与提案预检 | `GuardClient`、`GuardServerProvider`、`connectGuard`、`ws-telemetry`、`topology-client`、`examineLayoutProposal` |
| `@idt/hmi-core` (`packages/hmi-core`) | 2D SCADA 矢量画布、流体/旋转动画、几何贴合与光栅/视频导出 | `animations.ts`、`asset-fit.ts`、`draft.ts`、`export/{png,gif,mp4}.ts` |

## 2. `/ngx/*` 全量路由表与子路径安全规则（`routes.ts` & `app-routes.tsx`）

生产环境下 Vite `BASE_URL` 固定为 `"/ngx/"`，`routerBasename()` 自动归一为 `"/ngx"`；一切不经过 React Router `<Link>` 的原生 `<a href>`（如错误边界兜底跳转）**必须包裹 `withBasePath(path)`**，严禁裸跳 `/` 误落回宿主机 Angular 主门户。

| 路由模式（生产带 `/ngx` 前缀） | 页面组件 | 路由守卫 | 业务职责 |
| :--- | :--- | :--- | :--- |
| `/login` | `LoginPage` | `GuestOnly` | 独立访问 `/ngx/` 未持有效会话时的登录承接页 |
| `/` | `HomeRedirect` | `RequireAuth` | 按当前身份自动分流：企业管理员进 `/customers`，项目用户直达授权默认运行态场景 |
| `/customers` | `SelectCustomerPage` | `RequireTenant` | 企业管理员选择目标项目（卡片/列表遵守 TB 淡蓝表头与整行点击下钻） |
| `/customers/:customerId/scenes` | `CustomerScenesPage` | `RequireTenant` | 指定项目的 3D 数字孪生与 2D 组态场景实例管理工作台 |
| `/templates` | `TemplatesPage` | `RequireTenant` | 企业级场景母本库（`customer_id` 为空，供新建项目场景一键派生实例化） |
| `/runtime` | `DefaultRuntimePage` | `RequireAuth` | 自动解析当前项目/项目空间默认主场景并进入运行态（旧 `?pick=1` 已废弃） |
| `/cockpit` · `/cockpit/:menuKey` | `CockpitRoutePage` | `RequireAuth` | 九大业务菜单驾驶舱全景视图（`home/monitor/ai/energy/alarm/emc/config/log/user`） |
| `/digital-twin/runtime/:sceneId` | `TwinRuntimePage` | `RequireAuth` | **核心 3DGS / GLB 数字孪生运行态大屏**（挂载 `Original3dVisualHost` + 九大菜单顶栏 + AI Harness） |
| `/digital-twin/hmi/:hmiId` | `CockpitHmiRuntimePage` | `RequireAuth` | **核心 2D SCADA 工艺组态纯净运行态大屏**（企业与项目运维双角色共享，带启动过渡遮罩） |
| `/studio/editor/:sceneId` | `StudioEditorPage` | `RequireTenant` | 三维数字孪生场景编辑器（视角、热区 `hitVolumes`、槽位绑定与母本导出） |
| `/studio/hmi/:hmiId` | `HmiEditorPage` | `RequireTenant` | 二维 SCADA 工艺组态可视化设计器（无 `hmiId` 裸开 `/studio/hmi` 自动由 `HomeRedirect` 安全拦截导回） |
| `/settings` | `SettingsPage` | `RequireTenant` | 平台连接、主题皮肤与全局运行参数设置 |
| `RETIRED_APP_PATHS`（`/closed-loop`、`/dashboard`、`/devices/*`、`/digital-twin/scenes`、`/studio/assets`、`/console/scenes`） | `HomeRedirect` | `RequireAuth` | 已退役历史入口，访问时统一无损回落至当前身份对应的项目/默认运行态范围 |

## 3. 三维渲染宿主与 `twin-visual-v3.html` 单一真源架构

### 3.1 `engineRev` 双锁机制与 `postMessage` 通信总线
- **宿主组件**：[`Original3dVisualHost.tsx`](../../apps/web/src/features/scene-runtime/Original3dVisualHost.tsx) 通过同源 `<iframe>` 挂载 `/ngx/twin-visual-v3.html?_v=${engineRev}`，并将 `key={engineRev}` 绑在 iframe 上强制热刷。
- **双锁铁律**：修改 `public/twin-visual-v3.html` 或 `public/twin-api-bridge-v3.js` 后，**必须同步递增** `Original3dVisualHost.tsx` 中的 `engineRev` 与 `twin-visual-v3.html` 中 `<script src="twin-api-bridge-v3.js?_v=...">` 的版本号（当前 `20261220v131`），严禁出现 HTML 新、桥接脚本旧的缓存撕裂。
- **宿主 ↔ 引擎 6 类标准 `postMessage` 事件**：
  1. `3d-visual-load-scene`：宿主下发场景 ID、项目/项目空间范围（`visibleSiteIds`）与初始相机；
  2. `3d-visual-set-mode`：切换运行监控态（`runtime`）与场景编辑态（`studio`）；
  3. `3d-visual-role-updated`：实时同步四角色权限画像（`energyRole`、`allowEnergyControl`、只读锁定标志）；
  4. `3d-visual-cockpit-hud`：同步顶栏九大菜单切换、HUD 显隐与毛玻璃皮肤参数；
  5. `3d-visual-scene-cmd`：执行 AI Harness 或告警列表触发的**三维相机飞跃定位（Fly-To）**、设备高亮与剖切指令；
  6. `3d-visual-open-console`：从三维构件/卡片一键唤起宿主侧 2D 水路图、设备检查器抽屉或九大菜单子面板。

### 3.2 多构件 CAD GLB 防叠牌与 PlayCanvas LCC2 3DGS 规范
1. **`!equipKey` 根守卫防标签叠牌（必守）**：工业 CAD 导出的水泵、冷机、PLC 柜在单个设备节点下含数十个子 Mesh（如 `立式管道离心泵_2_flange`）。遍历场景树标记设备键时，**必须使用 `!equipKey` 根守卫 + 精确根名正则**（例如 `(!equipKey && (/^[1-9]$/.test(nm) || /^立式管道离心泵(?:_\d+)?$/.test(nm)))`），严禁无守卫 `startsWith` 覆盖子构件导致满屏重叠标签或台号全部坍缩为 `1#`。
2. **PlayCanvas LCC2 高斯泼溅（3DGS）**：兴隆湖等实景园区采用 PlayCanvas LCC2 / `.splat` 流式加载管线（由 `demo-center-gsplat-scene.test.ts` 守护加载时序），建筑热区拾取统一走后端 `hit-volumes` 透明包围盒；实景资源加载异常时必须优雅降级保留 2D 组态与告警操作能力。

## 4. 二维 SCADA 工艺组态内核（`features/hmi-editor` + `packages/hmi-core`）

1. **核心组件分工**：
   - `HmiEditorPage.tsx`：设计器主工作台（左图元库 + 中央无限缩放矢量画布 + 右侧停靠检查器 `InspectorPanel.tsx`）；
   - `PlatformDataBindingSection.tsx`：图元属性与平台 `siteId + deviceId + standardKey` 可视化绑定面板；
   - `useHmiLiveTelemetry.ts` & `api/platform.ts`：运行态批量拉取初始快照并挂载 WebSocket 实时流驱动管道流动动画、风机/水泵旋转与数字跳变；
   - `HmiRuntimeActionHost.tsx`：运行态点击受控设备弹出的右侧受控调参/启停抽屉宿主。
2. **两大 CSS 铁律（防样式缩水与丢失）**：
   - **像素单位 `px` 固化**：`hmi.css` 中的间距与字号变量必须保持 `px`，严禁改回 `rem`（避免被 3D 宿主根字号缩放连带缩小 `18.75%`）；
   - **Tailwind `@source` 扫描边界**：`features/hmi-editor/hmi.css` 通过 `@source` 限定了 Tailwind 扫描目录；凡在 `features/hmi-editor` 之外新建的共享组件，若使用 Tailwind 类名，必须同步在 `hmi.css` 注册 `@source` 或在 [`apps/web/src/styles/ngx-inspector.css`](../../apps/web/src/styles/ngx-inspector.css) 中提供原生 CSS 类。

## 5. 右侧配置检查器与光学图标比例标准（`ngx-inspector-ui-standard`）

全站所有右侧属性面板、配置抽屉与模态框统一对齐 [`InspectorPanel.tsx`](../../apps/web/src/features/hmi-editor/components/InspectorPanel.tsx) 与 [`ngx-inspector-ui.tsx`](../../apps/web/src/components/ngx-inspector-ui.tsx)（完整细则见 [`.agents/skills/ngx-inspector-ui-standard/SKILL.md`](../../.agents/skills/ngx-inspector-ui-standard/SKILL.md)）：

1. **停靠式全高右侧栏**：宽度 `368px–384px`（紧凑态 `312px`），深蓝底 `#0c1626` + 左边线 `1px solid #1f324d`；顶部吸顶 `48px` 标题栏 + 吸顶三段胶囊切换条（`样式 / 数据 / 动作`，高度 `34px`，选中态天蓝渐变 `#0ea5e9 -> #0284c7`）。
2. **`38px` 表单控件与 `NgxSelect` 铁律**：所有检查器与弹窗内的输入框（`NGX_INPUT_CLS`）和下拉选择器（Portal 渲染的 **`NgxSelect`** 或 3D HTML 内的 `enhanceSelect`）统一采用 **`38px` 标准高度**（仅多列动态子行内部可用 `32px`），**严禁退回浏览器原生裸 `<select>`**（由 `inspector-select.test.ts` 强制校验）。
3. **中文字体与 `EnergyGlyph` 光学比例（`1.35x–1.45x`）**：`EnergyGlyph` 统一采用 `viewBox="1 1 22 22"` 提升视觉填充率，图标像素尺寸固定为相邻中文字号的 `1.35–1.45` 倍（例如 `12.5–13px` 工具栏/按钮配 `17–18px` 图标，`14–16px` 标题配 `19–20px` 图标，`flex-shrink: 0`），严禁在中文旁使用 `11–13px` 微小图标或原始 Emoji。
4. **全站工作台列表规范**：与主门户一致，所有列表页撑满全宽无留白、最外层单层滚动、**表格表头统一采用淡蓝色（严禁纯白表头）**，整行点击触发主操作并做好行内按钮事件隔离（由 `tb-layout.test.ts` 守护）。
