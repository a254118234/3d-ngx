# Item 3 视觉门禁结果

- 状态：**BLOCKED**
- 目标 URL：https://43.143.117.44（allowLocalFallback=false）
- 运行时用例：0/0 PASS
- 预检阻塞：2
- 安全断言：data.auth、customerId/siteId 范围隔离、Trend 生产拒绝、只读写拒绝、CSV 公式中和

## 证据路径

## 阻塞原因与恢复条件
- TENANT_ADMIN 租户管理员登录: 登录表单加载超时。恢复条件：检查预览地址、账号权限和登录态后重新运行。
- CUSTOMER_USER 客户观察员登录: 登录表单加载超时。恢复条件：检查预览地址、账号权限和登录态后重新运行。
