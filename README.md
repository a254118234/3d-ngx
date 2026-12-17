# 3D-NGX · 智慧能源三维数字孪生与二维组态前端

基于 **React 19 + TypeScript + Vite 8 + WebGL2 / PlayCanvas** 构建的统一数字孪生驾驶舱与可视化组态工坊，融合三维园区/机房数字孪生、二维 SCADA 工艺组态、九大业务菜单驾驶舱及可插拔 **DeepSeek Energy AI Harness** 流式工作台。

- **全景架构与工程规范**：**[PLATFORM-ARCHITECTURE.md](./PLATFORM-ARCHITECTURE.md)**

## 本地开发联调（直连腾讯云接口）与发布

```bash
cd /Users/cuijinlong/Documents/workspace/3d-ngx

# 启动本地 http://localhost:5173 并直连腾讯云 https://43.143.117.44 接口
bash scripts/dev-local.sh

# 运行契约测试与生产编译
pnpm --dir apps/web exec vitest run
VITE_ASSET_BASE="" pnpm --dir apps/web build

# 一键发布至腾讯云 /ngx/ 静态容器（零后端重启）
node scripts/deploy-ngx.mjs --apply
```
