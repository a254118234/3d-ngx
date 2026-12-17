# AGENTS.md · 3d-ngx 数字孪生与智控前端研发指南

> **唯一权威知识库**：动手前请查阅同目录 **[`PLATFORM-ARCHITECTURE.md`](./PLATFORM-ARCHITECTURE.md)**（协同后端仓库位于 `../iot-rule-engine`）。

## 核心工程红线

1. **核心配置保护**：严禁修改 `apps/web/vite.config.ts` 与后端 `../iot-rule-engine/guard-server/guard-core`。生产编译固定执行 `VITE_ASSET_BASE="" pnpm --dir apps/web build`，确保 `dist/index.html` 静态资源前缀为 `/ngx/assets/*`。
2. **3D 单一真相源与版本锁**：三维引擎唯一代码源为 `apps/web/public/twin-visual-v3.html` 与 `twin-api-bridge-v3.js`；修改后必须同步递增 `Original3dVisualHost.tsx` 中的 `engineRev` 与 `twin-visual-v3.html` 中 `twin-api-bridge-v3.js?_v=` 参数（当前 `20261214v59`）。
3. **零裸 RPC 与角色隔离**：严禁直调 `/api/plugins/rpc/*`；一切调控与处方批准必须走后端五道安全护栏接口，`viewer` 只读角色与全域总览只读态严格禁用所有控制按钮。
4. **2D Tailwind 像素固化**：严禁将 2D 组态主题中固化为 `px` 的间距/字号变量改回 `rem`，防止受 3D 根字号影响整体缩小 18.75%。
5. **本地直连腾讯云联调**：本地开发执行 `bash scripts/dev-local.sh` 或 `bash restart-5173.sh`（端口 `:5173`，自动清空代理干扰并将 `/api` 与 `/api/ws` 转发至腾讯云 `https://43.143.117.44`）。
