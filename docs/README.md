# 3D-NGX 知识库目录总览（`docs/`）

[返回仓库根目录 README](../README.md) · [研发红线 AGENTS.md](../AGENTS.md) · [Claude 入口 CLAUDE.md](../CLAUDE.md) · [平台架构基线 PLATFORM-ARCHITECTURE.md](../PLATFORM-ARCHITECTURE.md) · [协同后端知识库](../../iot-rule-engine/docs/README.md)

本目录按照与协同后端主仓 [`../iot-rule-engine/docs/`](../../iot-rule-engine/docs/README.md) 完全对称的 **L0–L3 标准化分层规范** 组织，让任意 AI 大模型（Claude、Codex、Gemini、Antigravity 等）和前端/三维工程师无需盲扫 2.4 MB 的 `twin-visual-v3.html` 即可在 30 秒内掌握架构与实现边界。

## 1. 仓库知识库分层目录树

```text
3d-ngx/
├── README.md                          # 仓库总览、Monorepo 架构与常用联调/测试/发布命令
├── AGENTS.md                          # 全模型通用核心工程红线（8 条铁律）与分册导航
├── CLAUDE.md                          # Claude Code 自动加载入口（30 秒按任务跳转分册）
├── PLATFORM-ARCHITECTURE.md           # 唯一权威前端架构基线（engineRev 20261220v131）
│
├── docs/
│   ├── README.md                      # 本文件：docs/ 目录总门户与子包/母本包/技能包文档地图
│   ├── platform/                      # 【核心权威知识库】现行系统数据绑定、模块路由、流程护栏、权限与发版五册
│   │   ├── README.md                  # L0–L3 渐进式按需加载总索引与维护契约
│   │   ├── data-and-binding.md        # Zod scene-schema、WS 实时订阅、$stateEntity 23 槽位与母本 SHA-256 契约
│   │   ├── modules-and-routes.md      # 六大 packages/*、/ngx/* 路由表、3D postMessage 总线、2D HMI 与 38px 检查器规范
│   │   ├── workflows-and-guardrails.md# Token 免登接管、DeepSeek SSE 思维链、7 项受控微调五道护栏与跨屏跳转闭环
│   │   ├── access.md                  # 四角色 × 九大菜单驾驶舱权限矩阵、观察员只读硬封锁与范围隔离
│   │   └── operations.md              # 本地 :5173 联调、19 套 Vitest 契约测试、/ngx/ 排他锁发布与双回滚包轮转
│   │
│   ├── specs/                         # 【专项规格与母本开发指南】
│   │   └── README.md                  # 画面模板协议、三维场景母本包开发规范与内置技能包索引
│   │
│   └── reviews/                       # 【契约测试门禁与浏览器验收指南】
│       └── README.md                  # 19 套 Vitest 架构契约与 CDP 浏览器自动化验收矩阵说明
```

## 2. 子包就近文档、运行态母本包与内置技能包索引（禁止随意移动的路径）

以下 Markdown 文件作为**运行态静态母本清单（带三路 SHA-256 校验）**或**子包/内置技能就近文档**存放于原路径，只读查阅或按专门工具同步，**严禁手工改名或移出原目录**：

| 类别 | 路径 | 说明与保护约束 |
| :--- | :--- | :--- |
| **画面对接模板规范** | [`packages/data-adapter/src/screen-templates/README.md`](../packages/data-adapter/src/screen-templates/README.md) | 2D/3D 画面模板 JSON（`kind`、槽位与设备映射）对接契约（前端抽屉错误提示直接引用此路径） |
| **子包与引擎说明** | [`packages/data-adapter/README.md`](../packages/data-adapter/README.md) · [`packages/engine-adapter/README.md`](../packages/engine-adapter/README.md) · [`apps/web/src/engine/README.md`](../apps/web/src/engine/README.md) | 数据适配层、GLB `extras.hmi` 解析器与 WebGL 渲染内核说明 |
| **场景需求骨架模板** | [`apps/web/src/features/scene-editor/templates/requirements-skeleton.md`](../apps/web/src/features/scene-editor/templates/requirements-skeleton.md) | 场景编辑器代码直接导入的需求生成骨架，**严禁移动** |
| **三维场景母本包（SHA-256 锁定）** | [`apps/web/public/template-packs/tpl-chiller-unit/`](../apps/web/public/template-packs/tpl-chiller-unit/README-母本.md) · [`tpl-industrial-park-campus/`](../apps/web/public/template-packs/tpl-industrial-park-campus/README-母本.md) · [`tpl-sx5h-campus/`](../apps/web/public/template-packs/tpl-sx5h-campus/README-母本.md) | 运行态直接发布的标准母本资产包，受 `manifest.json` 三路 SHA-256 校验保护，**严禁手改而不重算清单** |
| **内置 AI 技能包** | [`.agents/skills/ngx-inspector-ui-standard/SKILL.md`](../.agents/skills/ngx-inspector-ui-standard/SKILL.md) · [`.agents/skills/hvac-3d-showcase/SKILL.md`](../.agents/skills/hvac-3d-showcase/SKILL.md) | 右侧 `38px NgxSelect` 检查器与图标光学比例标准、冷热源机房三维大屏复刻规格 |
| **本地验收输出目录** | `reports/`（`.gitignore` 忽略目录） | `scripts/acceptance/cdp-e2e.mjs` 浏览器自动化验收产物输出目录（非权威知识库） |
