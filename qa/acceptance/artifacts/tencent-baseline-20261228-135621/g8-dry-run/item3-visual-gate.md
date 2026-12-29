# Item 3 视觉门禁结果

- 状态：**BLOCKED**
- 目标 URL：https://43.143.117.44（allowLocalFallback=false）
- 运行时用例：0/0 PASS
- 预检阻塞：3
- 安全断言：data.auth、customerId/siteId 范围隔离、Trend 生产拒绝、只读写拒绝、CSV 公式中和

## 证据路径

## 阻塞原因与恢复条件
- 平台架构负责人框架蓝图: 平台架构负责人框架蓝图 未配置。恢复条件：提供可读的蓝图文件路径或 http(s) 地址后重新运行。
- 平台前端工程师改造节点: 平台前端工程师改造节点 未配置。恢复条件：提供可读的改造节点清单文件路径或 http(s) 地址后重新运行。
- SYS_ADMIN 系统管理员账号: SYS_ADMIN 系统管理员账号缺失 (SYS_ADMIN/SYS_ADMIN_USER/TB_SYS_ADMIN_USER, SYS_ADMIN_PASS/SYS_ADMIN_PASSWORD/TB_SYS_ADMIN_PASS)。恢复条件：在 ~/.config/guard-test-accounts.env 或环境变量中提供对应账号与口令，口令不会写入报告。
