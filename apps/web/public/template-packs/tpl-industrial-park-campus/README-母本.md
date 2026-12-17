# 通用工业园区 · 全域能耗总览与子资产联动模板 (tpl-industrial-park-campus)

面向工业园区、制造厂区、产业园、高校与医院园区的跨行业零代码三维总览标准母本。

## 核心特性
1. **ThingsBoard 同构 `$stateEntity` 资产物化遥测订阅**：6 张环绕统计部件（共 23 个固定 `slotKey` 槽位）默认全部绑定 `$stateEntity`，通过 `/api/ws` `ENTITY_DATA` 实时接收后端 `AssetRollupMaterializer` 3 秒微批物化指标。
2. **底部 `Contains` 动态子资产切换栏**：基于 `/api/relations/info/from/ASSET/{rootSiteId}?relationTypeGroup=COMMON` 自动发现根场站下属车间、厂房、楼栋或分园区 `Asset`，点击底部六边形胶囊即刻切换 `$stateEntity`，零硬编码适配任意客户拓扑。
3. **三维编辑态右侧检查器零代码 `DataKey` 槽位改绑**：点击顶栏「配置」或卡片右上角「配槽位」，可在 38px 下拉框中将任意槽位改绑到任意 `Asset`（蒸汽、天然气、给水、产值单耗属性）或单台现场 `Device` 测点，并自定义标题、标签、量纲单位（`kW`、`kWh`、`t/h`、`Nm³/h`、`GJ`、`kWh/m²`、`元`）与小数位数。
