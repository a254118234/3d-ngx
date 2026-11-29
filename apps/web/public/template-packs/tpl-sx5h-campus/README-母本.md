# 山西省第五人民医院 · 院区冷热源可视化模板 · 母本说明 (README v3.0)

本模板包为园区/医院总览级三维数字孪生母本（`campus-daynight-v1@1.0.0`），与二级机房母本 `tpl-chiller-unit`（`hvac-hud-v1@1.0.0`）组成完整的「院区零扎点楼体直点总览 → 3 秒无声游戏级城市破雾过场下钻 → 9 模块风冷热泵机柜组精益诊断」双层标准交付包。

## 母本目录结构
- `PROMPT-模板提示词.md`：汇集双场景零扎点直点交互、风机故障红光停转、轴向水流、4 套三维大气画布、6 套无声过场及弹窗选模的全量模板提示词规范
- `SKILL.md`：园区级纯 GLB 三维视觉红线、楼体拾取规范、语义角色与 AI 双轨构建准则
- `references/layout-spec.md`：左右悬浮毛玻璃栏 + 中央三维大气罗盘画布 + 4 字紧凑按钮规范
- `references/pipeline-pitfalls.md`：1:500 CAD 建筑白模归零、子网格 `subBoxes` 窄相射线拾取与轴向水流着色器避坑指南
- `references/bootstrap-checklist.md`：新医院实例派生、直传 GLB 模型、零扎点核验与无声过场验收清单
- `models/山西省第五人民医院院区.md`：`shanxi_5th_hospital.glb` 全部 10 个真实命名节点与点击交互映射表
- `template.json` / `scada3d-seed.json` / `binding-plan.json` / `object-binding.json` / `scene-jumps.json` / `style-pack.json`：完整声明式骨架与三维交互契约
- `dictionaries/core-dictionaries.json` & `dictionaries/fault-codes.json`：双工况诊断阈值字典与手册 §18 故障码映射
