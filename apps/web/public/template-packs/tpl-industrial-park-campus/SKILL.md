---
name: tpl-industrial-park-campus
description: 通用工业园区与多楼宇三维能源总览标准母本（6大可改绑环绕统计部件 + Contains 动态子资产切换栏）
---
# 通用工业园区三维总览母本规范

1. **新建客户场景套用流程**：
   - 在租户控制台点击「新建大屏 -> 三维实景」，选择「通用工业园区 · 全域能耗总览与子资产联动模板」并指定目标客户与场站（可保留内置园区基准 GLB 或一键上传客户实景 `.glb`）。
   - 实例化时自动将 `$stateEntity` 与 `campus_child_buildings`（`Contains` 关系查询）锚定至所选根场站 `Asset`，并自动发现场站下属全部子资产与现场设备别名。
2. **子资产属性约定（`SERVER_SCOPE`）**：
   - `showInBuildingBar`: `true` / `false`（控制是否在底部切换栏展示，默认自动展示所有业务车间/楼栋/分区子资产）；
   - `buildingSortOrder`: 整数排序权重；
   - `buildingAreaM2`: 建筑面积或车间核算面积（`m²`）；
   - `benchmarkEuiKwhM2` / `guideEuiKwhM2`: 能耗定额约束线与引导值。
