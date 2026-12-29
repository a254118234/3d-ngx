# Item 3 视觉门禁结果

- 状态：**FAIL**
- 目标 URL：https://www.nyws.site（allowLocalFallback=false）
- 运行时用例：0/24 PASS
- 预检阻塞：0
- 安全断言：data.auth、customerId/siteId 范围隔离、Trend 生产拒绝、只读写拒绝、CSV 公式中和

## DOM/CSS 四类断言
- 表格表头背景色：24/24 PASS
- 页面可见文本术语红线：24/24 PASS
- 企业侧/项目侧 5+5 主线菜单与白话命名：0/24 PASS
- 列表行 cursor:pointer 与整行可点击：24/24 PASS

## 运行护栏与残留问题
- Trend 生产拒绝：0/1 PASS
- studio 拦截路由：0/8 PASS
- overflow：24/24 PASS
- single-scroll：15/24 PASS
- 残留失败样本：permission-route、required-selectors、single-scroll、occlusion、enterprise-mainline-menus、data-auth、scope-isolation、permission-route、required-selectors、single-scroll、occlusion、enterprise-mainline-menus

## 顶层菜单实测
- tenant-admin/studio/1600 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/studio/1280 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/studio/1024 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/studio/768 enterprise expected=5 actual=0 labels=[] missing=["总览","项目","能耗与账单汇总","告警","账号与权限"] extra=[]
- tenant-admin/runtime/1600 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/runtime/1280 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/runtime/1024 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/runtime/768 enterprise expected=5 actual=0 labels=[] missing=["总览","项目","能耗与账单汇总","告警","账号与权限"] extra=[]
- tenant-admin/overview/1600 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/overview/1280 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/overview/1024 enterprise expected=5 actual=10 labels=["运营总览","组态大屏","项目与权限 项目管理 用户管理 角色权限","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","告警管理 告警信息 告警统计","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"] missing=["能耗与账单汇总","账号与权限"] extra=["组态大屏","结算与双碳考核 出账与结算 能耗定额考核 碳管理","智控与运维 AI 巡检 空调智控 运行计划与复盘 工单中心","网关管理 现场核查","主数据标准 标准物模型 设备型号库 电价政策库","物联与规则引擎 集成管理 数据转换器 计算字段 规则链 开放接口 任务调度 AI 模型","消息与通知 通知收件箱 已发送通知 通知收件人 通知模板 通知规则 通知配置"]
- tenant-admin/overview/768 enterprise expected=5 actual=0 labels=[] missing=["总览","项目","能耗与账单汇总","告警","账号与权限"] extra=[]
- customer-user/studio/1600 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/studio/1280 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/studio/1024 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/studio/768 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/runtime/1600 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/runtime/1280 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/runtime/1024 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/runtime/768 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/overview/1600 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/overview/1280 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/overview/1024 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]
- customer-user/overview/768 project expected=5 actual=0 labels=[] missing=["项目首页","设备监测","用能与账单","告警处理","策略控制"] extra=[]

## 证据路径
- tenant-admin/studio/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/studio/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/1600x900.png
- tenant-admin/studio/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/studio/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/1280x800.png
- tenant-admin/studio/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/studio/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/1024x768.png
- tenant-admin/studio/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/studio/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/768x1024.png
- tenant-admin/runtime/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/runtime/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/1600x900.png
- tenant-admin/runtime/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/runtime/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/1280x800.png
- tenant-admin/runtime/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/runtime/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/1024x768.png
- tenant-admin/runtime/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/runtime/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/768x1024.png
- tenant-admin/overview/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/overview/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/1600x900.png
- tenant-admin/overview/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/overview/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/1280x800.png
- tenant-admin/overview/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/overview/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/1024x768.png
- tenant-admin/overview/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/tenant-admin/overview/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/768x1024.png
- customer-user/studio/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/studio/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/1600x900.png
- customer-user/studio/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/studio/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/1280x800.png
- customer-user/studio/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/studio/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/1024x768.png
- customer-user/studio/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/studio/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/768x1024.png
- customer-user/runtime/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/runtime/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/1600x900.png
- customer-user/runtime/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/runtime/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/1280x800.png
- customer-user/runtime/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/runtime/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/1024x768.png
- customer-user/runtime/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/runtime/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/768x1024.png
- customer-user/overview/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/overview/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/1600x900.png
- customer-user/overview/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/overview/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/1280x800.png
- customer-user/overview/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/overview/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/1024x768.png
- customer-user/overview/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave10-nyws-20261228-153143/after/customer-user/overview/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/768x1024.png
