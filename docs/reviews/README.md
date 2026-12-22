# 架构契约门禁与浏览器验收指南（`docs/reviews/`）

[返回 docs 总览](../README.md) · [前端核心知识库](../platform/README.md) · [联调与发版手册](../platform/operations.md) · [协同后端评审记录](../../../iot-rule-engine/docs/reviews/README.md)

`3d-ngx` 采用 **“自动化架构契约单测（Vitest） + 浏览器 CDP 端到端实测”** 双重上线门禁：

1. **19 套静态与运行时契约测试**（[`apps/web/src/contracts/`](../../apps/web/src/contracts/)）：
   - 详见 [联调与发布分册 §2.1](../platform/operations.md#21-核心架构契约测试矩阵appswebsrcctestts)，覆盖九大菜单角色隔离、零裸 RPC 与五道工控护栏、DeepSeek SSE 思维链、`38px NgxSelect` 与 TB 淡蓝表头布局、PlayCanvas LCC2 3DGS 加载时序、天骄停机防误报门控及三套母本包 SHA-256 校验。
2. **浏览器自动化视觉与交互核查脚本**（[`scripts/`](../../scripts/)）：
   - `scripts/acceptance/cdp-e2e.mjs`：全链路冷启动、3D 铭牌材质映射、2D 同源运行态与控制台错误采集（输出至 `.gitignore` 忽略的本地 `reports/` 目录）；
   - `scripts/verify-cloud-ngx-browser.mjs`：腾讯云 `/ngx/` 线上生产环境实测巡检；
   - `scripts/verify-device-focus.mjs` / `verify-fan-spin.mjs` / `verify-hmi-geometry.mjs` / `verify-scene-widgets.mjs` / `verify-wysiwyg.mjs`：三维聚焦、风机动画、二维几何对齐与所见即所得专项验收。
