
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig(({ mode, command }) => {
  /*
   * 后端只有一个：guard-server。
   *
   * 3d-api（Python/FastAPI，曾经在 18080 / 8090 上）已废弃 ——
   * 不要再把代理指回去。
   *
   * 地址走 `.env.local` 的 `VITE_TB_BASE_URL`，默认腾讯云交付环境。
   * 本机跑 guard-server（bash guard-server/run.sh dev）时改成
   * `http://127.0.0.1:8090` 即可，**不必改本文件**。
   */
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const tbBase = env.VITE_TB_BASE_URL || "https://43.143.117.44";

  /*
   * `/api` 转发到平台。
   *
   * `ws: true` 不能漏（2026-11-24）：遥测走 `ws://host/api/ws` 推送。
   * Vite 不代理 WebSocket 时，浏览器建连直接失败 —— 而 HTTP 那条照常工作，
   * 所以表现为「页面有数，但实时性变差、每 3 秒还在轮询」，很难联想到
   * 是 dev server 没转发升级请求。
   *
   * `secure: false` —— 腾讯云交付环境用自签证书（NYWS Local CA）。
   * Node 侧代理默认拒绝不受信任的证书，表现为「登录一直失败」而日志里
   * 只有 TLS 错误。这里**只对这条代理**放行，不是全局
   * `NODE_TLS_REJECT_UNAUTHORIZED=0`（后者会把本进程所有 HTTPS 一起降级）。
   * 正式证书到位后可以删掉这一行。
   */
  const apiProxy = {
    "/api": {
      target: tbBase,
      changeOrigin: true,
      ws: true,
      secure: false,
    },
  };

  /*
   * 部署子路径（2026-12-04）。
   *
   * <p>3d-ngx 现在通过 nginx（energy-static）挂在 `/ngx/` 下，
   * 接口仍调 guard-server 的 `/api`。
   * 构建时必须让 Vite 把所有资源引用（`/assets/*.js`、`/models/*.glb` 等）
   * 都带上 `/ngx/` 前缀，否则线上全部 404。
   *
   * <p>★ 为什么 dev 仍是 `/`：
   * 开发者习惯 `http://localhost:5173/`。若 dev 也套 `/ngx/`，
   * 每个页面 URL 都多一层，且 vite proxy 的 `/api` 规则还要跟着调。
   * 两者不一致的风险已经由 `asset-base.ts` 读 `BASE_URL` 消除了 ——
   * 它跟着 Vite 走，dev 得到空串（不改写）、构建得到 `/ngx`。
   *
   * <p>`VITE_BASE_PATH` 可覆盖（交付到别的路径时用）。
   */
  const basePath = env.VITE_BASE_PATH || (command === "build" ? "/ngx/" : "/");

  return {
    base: basePath,
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "src"),
      },
      dedupe: ["react", "react-dom", "playcanvas"],
    },
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: apiProxy,
    },
    /*
     * `preview` 也必须代理 `/api`（2026-11-23 补）。
     *
     * 原配置只有 `host/port`。用 `pnpm build && pnpm preview` 在局域网
     * 另一台机器访问时，前端从 5173 加载正常，但所有 `/api/...` 请求
     * 都打到 5173 本身 —— 没有代理就是 404。
     *
     * 症状特别容易误判：**页面能打开、3D 模型却没有**，
     * 因为 GLB 是通过 `/api/energy/topology-assets?objectKey=...` 下载的。
     * 看起来像「模型没存到服务器」，实际是接口根本没通。
     *
     * 真正上生产要走 nginx，那时候这条不起作用 —— nginx 侧同样必须
     * 转发 `/api` 且放开大文件（模型 10MB 级）。见 docs/deployment.md。
     */
    preview: {
      host: true,
      port: 5173,
      proxy: apiProxy,
    },
  };
});
