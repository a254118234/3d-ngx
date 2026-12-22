# 专项规格与三维场景母本开发指南（`docs/specs/`）

[返回 docs 总览](../README.md) · [前端核心知识库](../platform/README.md) · [协同后端专项规格](../../../iot-rule-engine/docs/specs/README.md)

本目录汇总 `3d-ngx` 的画面模板协议、三维标准场景母本套件与 UI 检查器专项规范入口：

| 专项领域 | 权威文档路径 | 核心用途 |
| :--- | :--- | :--- |
| **画面对接模板协议** | [`packages/data-adapter/src/screen-templates/README.md`](../../packages/data-adapter/src/screen-templates/README.md) | 定义 `kind`、项目空间槽位与设备测点对接 JSON 格式（组态绑定抽屉直接校验此契约） |
| **右侧 38px 检查器与图标光学标准** | [`.agents/skills/ngx-inspector-ui-standard/SKILL.md`](../../.agents/skills/ngx-inspector-ui-standard/SKILL.md) | `EnergyGlyph` `1.35x–1.45x` 图标比例、`368–384px` 深色停靠栏、三段胶囊 Tab 与 `38px NgxSelect` 完整 CSS/组件规格 |
| **冷热源机房三维大屏复刻母本** | [`apps/web/public/template-packs/tpl-chiller-unit/README-母本.md`](../../apps/web/public/template-packs/tpl-chiller-unit/README-母本.md) · [`.agents/skills/hvac-3d-showcase/SKILL.md`](../../.agents/skills/hvac-3d-showcase/SKILL.md) | 风冷热泵/冷机机房三维布局、管道供红回蓝着色、24 个加载管线避坑点与设备交互全量规格 |
| **通用工业园区三维总览母本** | [`apps/web/public/template-packs/tpl-industrial-park-campus/README-母本.md`](../../apps/web/public/template-packs/tpl-industrial-park-campus/README-母本.md) | 园区级 `$stateEntity` 全域能耗总览与子楼栋/车间 `Contains` 动态联动规范 |
| **医院院区与地下冷热源双层母本** | [`apps/web/public/template-packs/tpl-sx5h-campus/README-母本.md`](../../apps/web/public/template-packs/tpl-sx5h-campus/README-母本.md) | 1:500 CAD 纯 GLB 院区楼体拾取、院领导总览 KPI 与 B1 机房双场景无损切换规范 |

> **母本文件保护提醒**：`apps/web/public/template-packs/**` 下的文件受 `manifest.json` 三路 SHA-256 哈希保护，请只读参考；确需演进母本时必须通过 [`scripts/export-template-package.mjs`](../../scripts/export-template-package.mjs) 同步更新清单摘要。
