# Wave11 三页只读登录态抽查证据

- 目标：`https://www.nyws.site`
- 登录后初始路由：`{data.get("loginRoute")}`
- 登录方式：复用 visual-gate HTTPS Chrome 参数、hydration 等待和选择器 `#username-input/#password-input`，兼容 `#ngx-login-username/#ngx-login-password`、`#loginUser/#loginPass`、`input[formcontrolname]`、email/password。
- 访问均为只读导航。设备列表行点击仅用于验证统一设备抽屉。

## device-monitor

- 请求路径：`/device-monitor/list`
- 实际 URL：`https://www.nyws.site/device-monitor/list`
- 实际路由：`/device-monitor/list`
- `document.title`：智慧能源管理平台
- 可见正文前 500 字：智慧能源管理平台 AIOT 物联网 · 智慧能源 能耗概览 组态大屏 告警管理 告警信息 告警统计 设备总览 网关监测 列表监控 图表监控 拓扑示图 控返统计 基础管理 空间管理 空间与位置 接入网关 设备与台账 能耗分项拓扑 网关管理 网关模板 模板列表 现场核查 监测与抄表 实时能耗 历史能耗 电能质量 手工填报 用能分析 综合能耗 分项能耗 区域能耗 峰谷分析 能源流向 计量与能耗诊断 抄表管理 异常能耗排查 线损分析 昼夜与假日能耗 闲时能耗 节能与双碳 负载预测 用能质量 用能建议 节能记录 账单与报表 用能账单 基础报表 综合诊断报告 盘查报告 暖通智控 空调智控 运行计划与复盘 智能策略 定时策略 场景策略 告警联动 联动策略 组合策略 同步策略 照明策略 AI 诊断专家 风险概览 风险列表 风险日历 AI 巡检 预测沙盘 监测分析 智能照明 环境监测 温控分析 天验 天骄观察 验收 项目 设备总览 > 列表监控 天骄科技园 设备监测 按项目空间实时监测网关链路、设备工况、数据鲜活度、告警与受控执行回执 更新于 15:44:59 刷新 网关 1 0 在线 设备 25 0 
- 可见 h1/h2/h3：[]
- 可见按钮/链接样本：["智慧能源管理平台 AIOT 物联网 · 智慧能源", "能耗概览", "组态大屏", "告警管理", "告警信息", "告警统计", "设备总览", "网关监测", "列表监控", "图表监控", "拓扑示图", "控返统计", "基础管理", "空间管理", "空间与位置", "接入网关", "设备与台账", "能耗分项拓扑", "网关管理", "网关模板", "模板列表", "现场核查", "监测与抄表", "实时能耗", "历史能耗", "电能质量", "手工填报", "用能分析", "综合能耗", "分项能耗", "区域能耗", "峰谷分析", "能源流向", "计量与能耗诊断", "抄表管理", "异常能耗排查", "线损分析", "昼夜与假日能耗", "闲时能耗", "节能与双碳"]
- 空态/错误文本：[]
- 关键 selector 计数：{"main": 0, "header": 1, "tb-side-menu": 1, "mat-sidenav": 1, "tb-menu-link": 56, "tb-menu-toggle": 13, "table": 0, "[role=\"row\"]": 0, "[role=\"dialog\"]": 0, "mat-drawer": 0, ".tb-list-body": 0, ".ngx-insp-card": 0}
- 横向 overflow：`False`，越界节点数：`0`
- scroll containers：`2`
```json
[
  {
    "selector": "tb-side-menu",
    "scrollHeight": 1115,
    "clientHeight": 636,
    "rect": {
      "left": 0,
      "top": 116,
      "right": 215,
      "bottom": 752,
      "width": 215,
      "height": 636
    }
  },
  {
    "selector": "div.monitor-card-grid",
    "scrollHeight": 2789,
    "clientHeight": 354,
    "rect": {
      "left": 255,
      "top": 420,
      "right": 1561,
      "bottom": 774,
      "width": 1306,
      "height": 354
    }
  }
]
```
- 点击验证：{"clicked": true, "kind": "control", "text": "monitor_heart 设备总览"}
- 统一设备抽屉：{"opened": false, "nodes": []}

## unified-device-drawer

- 请求路径：`/basics/devices`
- 实际 URL：`https://www.nyws.site/basics/devices`
- 实际路由：`/basics/devices`
- `document.title`：智慧能源管理平台
- 可见正文前 500 字：智慧能源管理平台 AIOT 物联网 · 智慧能源 能耗概览 组态大屏 告警管理 告警信息 告警统计 设备总览 网关监测 列表监控 图表监控 拓扑示图 控返统计 基础管理 空间管理 空间与位置 接入网关 设备与台账 能耗分项拓扑 网关管理 网关模板 模板列表 现场核查 监测与抄表 实时能耗 历史能耗 电能质量 手工填报 用能分析 综合能耗 分项能耗 区域能耗 峰谷分析 能源流向 计量与能耗诊断 抄表管理 异常能耗排查 线损分析 昼夜与假日能耗 闲时能耗 节能与双碳 负载预测 用能质量 用能建议 节能记录 账单与报表 用能账单 基础报表 综合诊断报告 盘查报告 暖通智控 空调智控 运行计划与复盘 智能策略 定时策略 场景策略 告警联动 联动策略 组合策略 同步策略 照明策略 AI 诊断专家 风险概览 风险列表 风险日历 AI 巡检 预测沙盘 监测分析 智能照明 环境监测 温控分析 天验 天骄观察 验收 项目 基础管理 > 设备与台账 天骄科技园区 实时设备 生命周期台账 业务分组 搜索条件 所属位置 全部位置 所属网关 全部网关 设备配置档 全部配置档 搜索 重置 Excel操作 设备名称
- 可见 h1/h2/h3：[]
- 可见按钮/链接样本：["智慧能源管理平台 AIOT 物联网 · 智慧能源", "能耗概览", "组态大屏", "告警管理", "告警信息", "告警统计", "设备总览", "网关监测", "列表监控", "图表监控", "拓扑示图", "控返统计", "基础管理", "空间管理", "空间与位置", "接入网关", "设备与台账", "能耗分项拓扑", "网关管理", "网关模板", "模板列表", "现场核查", "监测与抄表", "实时能耗", "历史能耗", "电能质量", "手工填报", "用能分析", "综合能耗", "分项能耗", "区域能耗", "峰谷分析", "能源流向", "计量与能耗诊断", "抄表管理", "异常能耗排查", "线损分析", "昼夜与假日能耗", "闲时能耗", "节能与双碳"]
- 空态/错误文本：[]
- 关键 selector 计数：{"main": 0, "header": 1, "tb-side-menu": 1, "mat-sidenav": 1, "tb-menu-link": 56, "tb-menu-toggle": 13, "table": 1, "[role=\"row\"]": 0, "[role=\"dialog\"]": 0, "mat-drawer": 0, ".tb-list-body": 0, ".ngx-insp-card": 0}
- 横向 overflow：`False`，越界节点数：`20`
- scroll containers：`2`
```json
[
  {
    "selector": "tb-side-menu",
    "scrollHeight": 1115,
    "clientHeight": 636,
    "rect": {
      "left": 0,
      "top": 116,
      "right": 215,
      "bottom": 752,
      "width": 215,
      "height": 636
    }
  },
  {
    "selector": "div.tb-basics-table-wrap",
    "scrollHeight": 3235,
    "clientHeight": 554,
    "rect": {
      "left": 233,
      "top": 242,
      "right": 1583,
      "bottom": 796,
      "width": 1350,
      "height": 554
    }
  }
]
```
- 点击验证：{"clicked": true, "kind": "row", "text": "1# 开利风冷热泵 编号 TJ-HP-01 天骄科技园 / 天骄科技园 / 户外开利热泵阵列区 蓝蜂边缘网关 (211126091085 / S7-200 SMART)【LF221 (v3.5.37)】 上级母表：1# 进线柜多功能电表 风冷/水源热泵机组 运行设备 开利 · 30RQ139XMSA 43.3kW · 冷/热155.8kW · DN80 PLC一系统 外机11 / VW2600~V"}
- 统一设备抽屉：{"opened": true, "nodes": [{"tag": "mat-drawer", "class": "mat-drawer tb-details-drawer mat-elevation-z4 mat-drawer-end mat-drawer-over mat-drawer-opened", "text": "1# 开利风冷热泵 风冷热泵机组 · 设备详情 close 详情 最新遥测 属性 告警 事件 通讯离线 / 断流 已静默 50.4 小时 看最新遥测 看设备告警 最后上报时间 2026/12/26 13:21:45 从站地址 / 设备编码 TJ-HP-01 上级 RTU / 父设备 蓝蜂边缘网关 (211126091085 / S7-200 SMART) 离线 离线时长 已静默 50.4 小时 实时设备 通过网关、API 或 DTU 自动采集 虚拟设备 人工录入或导入离线数据 基础信息 设备名称 设备编号 上级设备 用能品种 设备二级类型 产权性质 采集频率 用于判断数据缺口和计算补采点数 设备厂商（来自厂商型号库 · 禁手填） 设备型号（来自厂商型号库 · 禁手填） 设备一级类型（来自型号） 协议支持 设备序列号 设备标签 测点映射与远程调控契约 测点管理 设备上报字段与平台标准字段的对应关系 设备字段名 平台标准字段 单位 倍率 temp 温度 ℃ — humi 湿度 %RH — sys_run_state 系统运行状态 — — unit_switch 机组启停开关 R/W · s"}]}

## strategy-control

- 请求路径：`/smart-strategy/timing`
- 实际 URL：`https://www.nyws.site/smart-strategy/timing`
- 实际路由：`/smart-strategy/timing`
- `document.title`：智慧能源管理平台
- 可见正文前 500 字：智慧能源管理平台 AIOT 物联网 · 智慧能源 能耗概览 组态大屏 告警管理 告警信息 告警统计 设备总览 网关监测 列表监控 图表监控 拓扑示图 控返统计 基础管理 空间管理 空间与位置 接入网关 设备与台账 能耗分项拓扑 网关管理 网关模板 模板列表 现场核查 监测与抄表 实时能耗 历史能耗 电能质量 手工填报 用能分析 综合能耗 分项能耗 区域能耗 峰谷分析 能源流向 计量与能耗诊断 抄表管理 异常能耗排查 线损分析 昼夜与假日能耗 闲时能耗 节能与双碳 负载预测 用能质量 用能建议 节能记录 账单与报表 用能账单 基础报表 综合诊断报告 盘查报告 暖通智控 空调智控 运行计划与复盘 智能策略 定时策略 场景策略 告警联动 联动策略 组合策略 同步策略 照明策略 AI 诊断专家 风险概览 风险列表 风险日历 AI 巡检 预测沙盘 监测分析 智能照明 环境监测 温控分析 天验 天骄观察 验收 项目 智能策略 > 定时策略 天骄科技园 定时策略 定时策略 场景策略 告警联动 联动策略 组合策略 同步策略 照明策略 仅可查看策略 刷新 定时策略规则 0 还没有规则 启用 0 条 版本
- 可见 h1/h2/h3：[]
- 可见按钮/链接样本：["智慧能源管理平台 AIOT 物联网 · 智慧能源", "能耗概览", "组态大屏", "告警管理", "告警信息", "告警统计", "设备总览", "网关监测", "列表监控", "图表监控", "拓扑示图", "控返统计", "基础管理", "空间管理", "空间与位置", "接入网关", "设备与台账", "能耗分项拓扑", "网关管理", "网关模板", "模板列表", "现场核查", "监测与抄表", "实时能耗", "历史能耗", "电能质量", "手工填报", "用能分析", "综合能耗", "分项能耗", "区域能耗", "峰谷分析", "能源流向", "计量与能耗诊断", "抄表管理", "异常能耗排查", "线损分析", "昼夜与假日能耗", "闲时能耗", "节能与双碳"]
- 空态/错误文本：[]
- 关键 selector 计数：{"main": 0, "header": 1, "tb-side-menu": 1, "mat-sidenav": 1, "tb-menu-link": 56, "tb-menu-toggle": 13, "table": 0, "[role=\"row\"]": 0, "[role=\"dialog\"]": 0, "mat-drawer": 0, ".tb-list-body": 0, ".ngx-insp-card": 0}
- 横向 overflow：`False`，越界节点数：`0`
- scroll containers：`1`
```json
[
  {
    "selector": "tb-side-menu",
    "scrollHeight": 1199,
    "clientHeight": 636,
    "rect": {
      "left": 0,
      "top": 116,
      "right": 215,
      "bottom": 752,
      "width": 215,
      "height": 636
    }
  }
]
```
- 点击验证：{"clicked": true, "kind": "control", "text": "monitor_heart 设备总览"}
- 统一设备抽屉：{"opened": false, "nodes": []}

## hvac-control-candidate

- 请求路径：`/hvac-control`
- 实际 URL：`https://www.nyws.site/hvac-control`
- 实际路由：`/hvac-control`
- `document.title`：智慧能源管理平台
- 可见正文前 500 字：
- 可见 h1/h2/h3：[]
- 可见按钮/链接样本：[]
- 空态/错误文本：[]
- 关键 selector 计数：{"main": 0, "header": 0, "tb-side-menu": 0, "mat-sidenav": 0, "tb-menu-link": 0, "tb-menu-toggle": 0, "table": 0, "[role=\"row\"]": 0, "[role=\"dialog\"]": 0, "mat-drawer": 0, ".tb-list-body": 0, ".ngx-insp-card": 0}
- 横向 overflow：`False`，越界节点数：`0`
- scroll containers：`0`
```json
[]
```
- 点击验证：{"clicked": false, "kind": "none", "rowCount": 0}
- 统一设备抽屉：{"opened": false, "nodes": []}

