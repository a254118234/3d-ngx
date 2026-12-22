# 历史原型、本地验收报告与辅助目录说明（`docs/archive/`）

[返回 docs 总览](../README.md) · [前往最新权威知识库](../platform/README.md)

> **重要提示（供 AI 智能体与开发者注意）**：
> 为避免破坏构建脚本与 `.gitignore` 忽略约定，仓库内以下三类历史/辅助目录保留在原位，但**均不属于 `3d-ngx` 现行权威架构规范**（开发与排障一律以 [`PLATFORM-ARCHITECTURE.md`](../../PLATFORM-ARCHITECTURE.md) 与 [`docs/platform/*`](../platform/README.md) 为准）：

1. **`reports/`（`.gitignore` 忽略的本地自动化验收输出目录）**：
   - 存放 `scripts/acceptance/cdp-e2e.mjs` 运行生成的截图、指标与早期批次归档笔记（如 `board.md`、`drift.md`、`fix-B0-B1.md`、`guardrail-matrix.md`、`twin-comparison.md`）。这些文件是特定时间点的本地测试快照，不纳入 Git 主干架构约束。
2. **`template01/`（早期纯静态三维 HUD 视觉参考原型）**：
   - 2026-11 阶段的静态 HTML/CSS 视觉草图母版，相关切角卡片、全息网格与顶栏时钟规范早已正式吸收进 `apps/web/src/features/scene-widgets/` 与 `public/twin-visual-v3.html`，**严禁在业务代码中直接引用或修改 `template01/`**。
3. **`150-server-skill/`（内网五机互访中转网络工具包）**：
   - 属于开发机跨网段 SSH/Mesh 连接辅助脚本与说明，与 `3d-ngx` 数字孪生及二维组态前端业务代码无关。
