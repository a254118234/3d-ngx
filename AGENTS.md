# AGENTS.md · 3d-ngx 数字孪生与智控前端研发指南

> **唯一权威知识库**：动手前请查阅同目录 **[`PLATFORM-ARCHITECTURE.md`](./PLATFORM-ARCHITECTURE.md)** 与 **[`docs/platform/README.md`](./docs/platform/README.md)**（Claude Code 入口同步见 [`CLAUDE.md`](./CLAUDE.md)，协同后端仓库位于 `../iot-rule-engine`）。

先看[快速定位](./PLATFORM-ARCHITECTURE.md#快速定位)，按任务按需加载对应分册（[`data-and-binding.md`](./docs/platform/data-and-binding.md) 场景 Schema 与实时绑定 · [`modules-and-routes.md`](./docs/platform/modules-and-routes.md) 包结构、路由与 3D/2D 引擎 · [`workflows-and-guardrails.md`](./docs/platform/workflows-and-guardrails.md) 交互闭环、AI Harness 与五道护栏 · [`access.md`](./docs/platform/access.md) 四角色 × 九大菜单权限矩阵 · [`operations.md`](./docs/platform/operations.md) 本地联调、契约测试与 `/ngx/` 受管发布）。路由、权限、引擎桥接与发布脚本变更须同步更新对应分册。

## 核心工程红线

1. **核心配置保护**：严禁修改 `apps/web/vite.config.ts` 与后端 `../iot-rule-engine/guard-server/guard-core`。生产编译固定执行 `VITE_ASSET_BASE="" pnpm --dir apps/web build`，确保 `dist/index.html` 静态资源前缀为 `/ngx/assets/*`。
2. **3D 单一真相源与版本锁**：三维引擎唯一代码源为 `apps/web/public/twin-visual-v3.html` 与 `twin-api-bridge-v3.js`；修改后必须同步递增 `Original3dVisualHost.tsx` 中的 `engineRev` 与 `twin-visual-v3.html` 中 `twin-api-bridge-v3.js?_v=` 参数（当前 `20261220v131`）。
3. **零裸 RPC 与角色隔离**：严禁直调 `/api/plugins/rpc/*`；一切调控与处方批准必须走后端五道安全护栏接口，`viewer` 只读角色与全域总览只读态严格禁用所有控制按钮。全站用户可见文案严守 **`企业 / 项目 / 项目空间`** 术语铁律（禁出现“租户 / 客户 / 场站 / 开户”）。
4. **2D Tailwind 像素固化**：严禁将 2D 组态主题中固化为 `px` 的间距/字号变量改回 `rem`，防止受 3D 根字号影响整体缩小 18.75%。
5. **本地直连腾讯云联调**：本地开发执行 `bash scripts/dev-local.sh` 或 `bash restart-5173.sh`（端口 `:5173`，自动清空代理干扰并将 `/api` 与 `/api/ws` 转发至腾讯云 `https://43.143.117.44`）。
6. **生产发布包保留铁律**。每次生产发布先保护本组件当前已验收版本。待新版本上线及验收正常后自动清理本组件的历史发布包，运行版单独保留，另留最近两个可独立回滚的不同版本。按成功上线顺序与 SHA-256 去重。验收失败、中断、并发、归属不明或不足两个可用版本时禁止删包。不得清空备份目录或触碰配置、数据、模型、日志与其他服务。复查服务并报告保留版本和磁盘用量。单独更新 `/ngx/` 禁止清理后端包或重启后端。
7. **表单控件统一遵循 ThingsBoard（TB）与 38px 检查器规范**。所有新增、改动的页面、筛选栏、表格行内编辑、弹窗和抽屉均遵循[平台表单控件规范](../iot-rule-engine/PLATFORM-ARCHITECTURE.md#6-tb-表单控件规范)及本仓 `38px NgxSelect` 检查器标准（见 [模块与 UI 标准](./docs/platform/modules-and-routes.md#5-右侧配置检查器与光学图标比例标准ngx-inspector-ui-standard)）。Select、Input、选项卡、Checkbox、单选、开关、日期时间、按钮、验证提示等复用本工程共享组件，对齐 TB 的外观、密度、状态与键盘交互。禁止逐页仿制，验收覆盖焦点、必填、禁用、只读、错误、长文本及窄屏浮层。
8. **全平台页面全宽、单层滚动与列表交互铁律**。所有业务页面撑满可用宽度、两侧不留白；最外层自适应高度，严禁出现双层滚动条（滚动仅收口到唯一内部内容区或表格体）；所有列表页样式统一且**表头统一使用淡蓝色（禁止纯白表头）**；列表交互按优先级分层，优先支持点击表格行直接触发高频主功能（行内复选框与按钮隔离事件），详见[页面布局、单层滚动与列表交互规范](../iot-rule-engine/PLATFORM-ARCHITECTURE.md#7-页面布局单层滚动与列表交互规范)。
