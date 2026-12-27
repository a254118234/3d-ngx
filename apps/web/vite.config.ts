import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";

function ngxDevLiveInspectorPlugin(rootDir: string): Plugin {
  const inspectorDir = path.resolve(rootDir, "../../.live-inspector");
  return {
    name: "ngx-dev-live-inspector",
    apply: "serve",
    configureServer(server) {
      fs.mkdirSync(inspectorDir, { recursive: true });
      fs.writeFileSync(
        path.join(inspectorDir, "server-ready.json"),
        JSON.stringify({ startedAt: Date.now(), pid: process.pid }, null, 2),
      );
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? "";
        const pathname = rawUrl.split("?")[0] ?? "";

        // 1. Pre-serve /vendor/meshopt_decoder.js directly so Vite /public transform error can NEVER happen
        if (pathname === "/vendor/meshopt_decoder.js" || pathname === "/static/vendor/meshopt_decoder.js") {
          const decFile = path.join(rootDir, "vendor/meshopt_decoder.js");
          if (fs.existsSync(decFile)) {
            res.statusCode = 200;
            res.setHeader("Content-Type", "application/javascript; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(fs.readFileSync(decFile));
            return;
          }
        }

        // 2. Same-origin live Chrome remote control & GPU screenshot relay
        if (!pathname.startsWith("/__ngx_dev/")) {
          next();
          return;
        }

        // Inspector 会写入命令和截图，不能随 Vite host:true 暴露给局域网。
        const remoteAddress = String(req.socket?.remoteAddress || "").replace(/^::ffff:/, "");
        if (remoteAddress !== "127.0.0.1" && remoteAddress !== "::1") {
          res.statusCode = 403;
          res.end(JSON.stringify({ ok: false, error: "仅允许本机开发检查器" }));
          return;
        }

        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");

        if (pathname === "/__ngx_dev/cmd" && req.method === "GET") {
          const cmdFile = path.join(inspectorDir, "cmd.json");
          if (fs.existsSync(cmdFile)) {
            res.end(fs.readFileSync(cmdFile, "utf8"));
          } else {
            res.end(JSON.stringify({ seq: 0 }));
          }
          return;
        }

        if ((pathname === "/__ngx_dev/heartbeat" || pathname === "/__ngx_dev/report") && req.method === "POST") {
          const chunks: Buffer[] = [];
          let settled = false;
          const finishJson = (code: number, payload: Record<string, unknown>) => {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            if (!res.writableEnded) {
              res.statusCode = code;
              res.end(JSON.stringify(payload));
            }
          };
          const safetyTimer = setTimeout(() => finishJson(200, { ok: false, timeout: true }), 1500);
          req.on("data", (c: Buffer) => chunks.push(c));
          req.on("error", (err) => finishJson(400, { ok: false, error: String(err) }));
          req.on("end", () => {
            if (settled) return;
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
              if (pathname === "/__ngx_dev/heartbeat") {
                fs.writeFileSync(
                  path.join(inspectorDir, "heartbeat.json"),
                  JSON.stringify({ ...body, receivedAt: Date.now() }, null, 2),
                );
              } else {
                const pngBase64 = body.pngBase64;
                const shotName = body.shotName;
                const meta: Record<string, unknown> = { ...body };
                delete meta.pngBase64;
                if (typeof pngBase64 === "string" && pngBase64.startsWith("data:image/png;base64,")) {
                  const b64 = pngBase64.slice("data:image/png;base64,".length);
                  const safeName = String(shotName ?? `shot-${String(meta.seq ?? Date.now())}`).replace(
                    /[^a-zA-Z0-9_-]/g,
                    "_",
                  );
                  const outPng = path.join(inspectorDir, `${safeName}.png`);
                  fs.writeFileSync(outPng, Buffer.from(b64, "base64"));
                  meta.savedPngPath = outPng;
                }
                fs.writeFileSync(
                  path.join(inspectorDir, "report.json"),
                  JSON.stringify({ ...meta, receivedAt: Date.now() }, null, 2),
                );
              }
              finishJson(200, { ok: true });
            } catch (err) {
              finishJson(400, { ok: false, error: String(err) });
            }
          });
          return;
        }

        res.end(JSON.stringify({ ok: true }));
      });
    },
  };
}

function ngxCosBridgeRewritePlugin(rootDir: string, cosBase: string): Plugin {
  return {
    name: "ngx-cos-bridge-rewrite",
    apply: "build",
    closeBundle() {
      if (!cosBase) return;
      const distHtml = path.resolve(rootDir, "dist", "twin-visual-v3.html");
      if (!fs.existsSync(distHtml)) return;
      const src = fs.readFileSync(distHtml, "utf8");
      const replaced = src.replace(
        /<script\s+src="\.\/twin-api-bridge-v3\.js(\?_v=[^"]*)?"><\/script>/,
        (_m, qs = "") =>
          `<script>window.__NGX_ASSET_BASE=window.__NGX_ASSET_BASE||${JSON.stringify(cosBase)};</script>\n  <script crossorigin="anonymous" src="${cosBase}/ngx/twin-api-bridge-v3.js${qs}"></script>`,
      );
      if (replaced !== src) {
        fs.writeFileSync(distHtml, replaced, "utf8");
      }
    },
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const tbBase = env.VITE_TB_BASE_URL || "https://43.143.117.44";

  const apiProxy = {
    "/api": {
      target: tbBase,
      changeOrigin: true,
      ws: true,
      // 仅让 Vite 代理接受现场自签名证书。不要修改 NODE_TLS_REJECT_UNAUTHORIZED，
      // 否则同一开发进程里的所有 HTTPS 请求都会失去证书校验。
      secure: false,
    },
  };

  const basePath = env.VITE_BASE_PATH || (command === "build" ? "/ngx/" : "/");
  const rawCosBase = (process.env.VITE_ASSET_BASE || env.VITE_ASSET_BASE || "")
    .trim()
    .replace(/\/+$/, "");
  const cosAssetBase = command === "build" && /^https?:\/\//i.test(rawCosBase) ? rawCosBase : "";

  return {
    base: basePath,
    ...(cosAssetBase
      ? {
          experimental: {
            renderBuiltUrl(filename: string) {
              const clean = filename.replace(/^\/+/, "");
              if (/\.worker-[^/]+\.js$/i.test(clean)) {
                return { runtime: `new URL(${JSON.stringify(`${basePath}${clean}`)}, location.href).href` };
              }
              return `${cosAssetBase}/ngx/${clean}`;
            },
          },
        }
      : {}),
    plugins: [
      ngxDevLiveInspectorPlugin(import.meta.dirname),
      ...(cosAssetBase ? [ngxCosBridgeRewritePlugin(import.meta.dirname, cosAssetBase)] : []),
      react(),
      tailwindcss(),
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            includeDependenciesRecursively: true,
            groups: [
              {
                name: "playcanvas",
                test: /node_modules[\\/]playcanvas[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 3,
              },
              {
                name: "echarts",
                test: /node_modules[\\/]echarts[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 3,
              },
              {
                name: "antd",
                test: /node_modules[\\/]antd[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 2,
              },
              {
                name: "echarts-react",
                test: /node_modules[\\/]echarts-for-react[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 4,
              },
              {
                name: "scene-runtime",
                test: /src[\\/]features[\\/]scene-runtime[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 4,
              },
              {
                name: "scene-widgets",
                test: /src[\\/]features[\\/]scene-widgets[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 4,
              },
              {
                name: "hmi-editor",
                test: /src[\\/]features[\\/]hmi-editor[\\/]/,
                maxSize: 600 * 1024,
                minSize: 64 * 1024,
                priority: 4,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "src"),
      },
      dedupe: ["react", "react-dom", "playcanvas"],
    },
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      proxy: apiProxy,
      watch: {
        ignored: ["**/public/**", "**/dist/**", "**/reports/**", "**/.live-inspector/**"],
      },
    },
    preview: {
      host: true,
      port: 5173,
      proxy: apiProxy,
    },
  };
});
