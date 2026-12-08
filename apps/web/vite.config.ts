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

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const tbBase = env.VITE_TB_BASE_URL || "https://43.143.117.44";
  if (command === "serve" && tbBase.startsWith("https://")) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  }

  const apiProxy = {
    "/api": {
      target: tbBase,
      changeOrigin: true,
      ws: true,
      secure: false,
    },
  };

  const basePath = env.VITE_BASE_PATH || (command === "build" ? "/ngx/" : "/");

  return {
    base: basePath,
    plugins: [ngxDevLiveInspectorPlugin(import.meta.dirname), react(), tailwindcss()],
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
