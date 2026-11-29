# 跨模型协作、权限边界与模板实例化开发规范 (GOVERNANCE v3.0)

## 1. 唯一运行主平台与跨模型交接总则
- **唯一活跃主平台**：`http://127.0.0.1:8090/`（仓库目录 `/Volumes/Data/workspace/3d-api`，承载完整 FastAPI 后端与 `app/static/index.html` WebGL2 数字孪生工作台）。
- **静态资产共享库**：`/Volumes/Data/workspace/3d-ngx` 提供共享 `.glb` 模型与 `template-packs/` 模板包本地开发目录，不再作为 `:5173` 前端主入口启动，且 `3d-ngx/apps/web/vite.config.ts` 保持冻结不可修改。
- **三路无损双向同步**：支持开发人员在数据库与本地 `template-packs/` / `data/instance-packs/` 目录之间执行基于 `manifest.json` SHA-256 基线的三路无损双向同步（`./.venv/bin/python scripts/sync_templates.py`），双端并发修改自动归档备份、零数据丢失。
- **无缝交接入口**：外部开发工具（DeepSeek、WorkBuddy、Codewhale、Cursor 等）介入时，直接读取工作区根 `AGENTS.md`、`3d-api/AGENTS.md`、`3d-api/docs/ARCHITECTURE-AND-BOUNDARIES.md`、`3d-api/docs/TEMPLATE-INSTANTIATION-PLAYBOOK.md` 及本模板包 `PROMPT-模板提示词.md` / `GOVERNANCE-权限与开发边界.md`。

## 2. 四类角色权限矩阵（RBAC 与 AI 边界）
| 角色标识 | 典型主体 | 允许的操作范围 | 禁止越权的红线 |
| --- | --- | --- | --- |
| `CUSTOMER_USER` | 医院/园区运行值班员 (`customer@126.com`) | 查看本客户授权场站三维实例、实时遥测、楼体/设备抽屉与历史回放 | 禁止访问 `/api/ai-studio/*`、禁止修改模板或实例布局、禁止上传/删除模型、禁止跨客户读取 |
| `TENANT_ADMIN` | 租户实施工程师 (`tenant@126.com`) | 上传 `.glb` 至平台目录、弹窗选择模板派生客户实例、执行 L1 补丁与 L2 沙箱微件编排、将成熟实例反向沉淀为新母本 | 禁止直接覆写 `readonly=1` 基线模板运行配置、禁止上传 `.splat/.ply`、禁止写入悬浮 3D 扎点 |
| `AI_STUDIO_AGENT` | 平台内置双轨构建器 (支持切换 DeepSeek 等模型) | 仅对客户实例 (`kind='instance'`) 生成 L1 RFC6902 Patch 预览或 L2 `overrides/*.js` 沙箱微件代码，经人工确认门控后落库 | 禁止绕过 `confirmed=true` 门控、禁止硬编码设备 UUID、禁止在 L2 微件访问 `window/document/fetch` |
| `CORE_ENGINE_DEV` | 平台核心研发与外部 AI 编程助手 | 按 `TEMPLATE-INSTANTIATION-PLAYBOOK.md` 演进模板契约或受控升级 L0 渲染/后端内核，修改后必跑 `scripts/verify_boundaries.py` | 禁止破坏双模板双实例纯净基线、禁止恢复 3D 扎点或过场音频、禁止泄露密钥或改动冻结配置 |

## 3. L0 / L1 / L2 三层架构与修改边界
1. **L0 平台内核层（受控保护区）**：
   - 范围：`app/static/index.html`（WebGL2 渲染管线、天穹与全息罗盘着色器、6 套无声过场、`subBoxes` 射线拾取）、`app/routers/*`、`app/services/*`、`app/db.py`。
   - 准则：**常规交付新客户、新医院或新机房项目时零修改 L0 代码**；仅当升级全平台通用渲染/交互能力时才按受控流程变更，并通过 `python scripts/verify_boundaries.py` 验收。
2. **L1 模板母本层（版本化契约区）**：
   - 范围：`tpl-sx5h-campus`、`tpl-chiller-unit` 及其 `PROMPT-模板提示词.md`、`SKILL.md`、`object-binding.json`、`scene-jumps.json`、`style-pack.json`。
   - 准则：数据库中母本 `readonly=1` 不可被实例补丁直接篡改；母本演进通过模板文件编辑、三路无损磁盘同步（自动递增 `revision` 并记录快照）或从验证通过的客户实例调用 `POST /api/ai-studio/topologies/{id}/promote-template` 升版沉淀。
3. **L2 客户实例层（日常交付工作区）**：
   - 范围：`inst-*` 客户三维大屏实例、`dashboard_revision`（L1 布局补丁栈）与 `dashboard_code_override`（L2 沙箱微件栈）。
   - 准则：所有客户个性化看板调整、卡片增删、机理诊断微件均在 L2 实例层完成，100% 绑定语义角色（`inlet_meter`、`heat_pump_units`、`circulation_pumps`）与标准点位字典，随时支持一键回滚。

## 4. 模板实例化标准 6 步流水线（无需改动内核）
1. **准备或上传纯 GLB 模型**：确认模型为原点归零的标准 `.glb`（严禁 `.splat/.ply`），在新建大屏弹窗直接上传至 `/api/energy/scene-catalog/upload` 或选用平台既有模型。
2. **弹窗缩略图选模**：通过高清缩略图模板选择器选定院区母本 `tpl-sx5h-campus` 或机房母本 `tpl-chiller-unit`。
3. **场站作用域与语义角色自动挂接**：调用 `POST /api/energy/topologies`（或一键派生），由 `auto_bind_instance_to_topology` 自动完成场站下设备角色绑定，保持 `spatialProxies: []` 零扎点。
4. **L1 声明式布局微调**：通过 `/api/ai-studio/topologies/{id}/patch/preview` → `apply` 调整左右玻璃栏卡片槽位与标题。
5. **L2 隔离沙箱微件扩展**：需要定制算法卡片时，在 `overrides/*.js` 编写纯 `export function render(ctx)` 模块，经 `validate_override_code` 11 项安全规则校验后挂载至实例，并可发布至租户微件库复用。
6. **验收与母本反哺**：核验楼体/设备直点、风机故障红光停转、轴向水流、大气画布与无声过场无误后交付客户；若具备行业通用价值，调用 `promote-template` 脱敏沉淀为新版本母本。
