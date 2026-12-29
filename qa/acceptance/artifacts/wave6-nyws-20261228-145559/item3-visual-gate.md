# Item 3 视觉门禁结果

- 状态：**FAIL**
- 目标 URL：https://www.nyws.site（allowLocalFallback=false）
- 运行时用例：0/24 PASS
- 预检阻塞：0
- 安全断言：data.auth、customerId/siteId 范围隔离、Trend 生产拒绝、只读写拒绝、CSV 公式中和

## DOM/CSS 四类断言
- 表格表头背景色：24/24 PASS
- 页面可见文本术语红线：6/24 PASS
- 企业侧/项目侧 5+5 主线菜单与白话命名：0/24 PASS
- 列表行 cursor:pointer 与整行可点击：24/24 PASS

## 运行护栏与残留问题
- Trend 生产拒绝：0/1 PASS
- studio 拦截路由：4/8 PASS
- overflow：0/24 PASS
- single-scroll：6/24 PASS
- 残留失败样本：permission-route、required-selectors、overflow、single-scroll、occlusion、forbidden-terms、enterprise-mainline-menus、data-auth、scope-isolation、permission-route、required-selectors、overflow

## 证据路径
- tenant-admin/studio/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/studio/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/1600x900.png
- tenant-admin/studio/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/studio/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/1280x800.png
- tenant-admin/studio/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/studio/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/1024x768.png
- tenant-admin/studio/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/studio/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/studio/768x1024.png
- tenant-admin/runtime/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/runtime/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/1600x900.png
- tenant-admin/runtime/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/runtime/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/1280x800.png
- tenant-admin/runtime/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/runtime/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/1024x768.png
- tenant-admin/runtime/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/runtime/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/runtime/768x1024.png
- tenant-admin/overview/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/overview/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/1600x900.png
- tenant-admin/overview/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/overview/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/1280x800.png
- tenant-admin/overview/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/overview/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/1024x768.png
- tenant-admin/overview/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/tenant-admin/overview/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/tenant-admin/overview/768x1024.png
- customer-user/studio/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/studio/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/1600x900.png
- customer-user/studio/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/studio/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/1280x800.png
- customer-user/studio/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/studio/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/1024x768.png
- customer-user/studio/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/studio/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/studio/768x1024.png
- customer-user/runtime/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/runtime/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/1600x900.png
- customer-user/runtime/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/runtime/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/1280x800.png
- customer-user/runtime/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/runtime/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/1024x768.png
- customer-user/runtime/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/runtime/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/runtime/768x1024.png
- customer-user/overview/1600px viewport=1600x900 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/overview/1600x900.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/1600x900.png
- customer-user/overview/1280px viewport=1280x800 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/overview/1280x800.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/1280x800.png
- customer-user/overview/1024px viewport=1024x768 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/overview/1024x768.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/1024x768.png
- customer-user/overview/768px viewport=768x1024 after=../qa/acceptance/artifacts/wave6-nyws-20261228-145559/after/customer-user/overview/768x1024.png before=../qa/acceptance/artifacts/tencent-baseline-20261228-135621/wave5-tenant-customer-20261228-1425/after/customer-user/overview/768x1024.png
