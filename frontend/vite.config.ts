import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import type { Plugin } from "vite";

// ── Cesium 静态资源（不引入第三方插件）──────────────────────────────────────────
// Cesium 运行时需要 Workers/Assets/ThirdParty/Widgets，以 CESIUM_BASE_URL（"/cesium/"）提供。
// dev：中间件把 /cesium/* 映射到 node_modules/cesium/Build/Cesium/*；build：复制到 dist/cesium/。
const CESIUM_BUILD = resolve(__dirname, "node_modules/cesium/Build/Cesium");
const CESIUM_DIRS = ["Workers", "Assets", "ThirdParty", "Widgets"];
const CESIUM_MIME: Record<string, string> = {
  ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".wasm": "application/wasm", ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json", ".xml": "application/xml", ".html": "text/html", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ktx2": "image/ktx2", ".bin": "application/octet-stream",
};

function cesiumAssets(): Plugin {
  let outDir = "dist";
  let isBuild = false;
  return {
    name: "ggip-cesium-assets",
    // 只有真正的 vite build 才复制：vitest 关闭时也会触发 closeBundle（outDir 是占位的 dummy 目录）
    configResolved(cfg) { outDir = resolve(cfg.root, cfg.build.outDir); isBuild = cfg.command === "build"; },
    configureServer(server) {
      server.middlewares.use("/cesium", (req, res, next) => {
        const rel = normalize(decodeURIComponent((req.url ?? "/").split("?")[0])).replace(/^([\/])+/, "");
        const file = join(CESIUM_BUILD, rel);
        // 防目录穿越：必须仍在 Cesium Build 目录内
        if (!file.startsWith(CESIUM_BUILD) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader("Content-Type", CESIUM_MIME[extname(file).toLowerCase()] ?? "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (!isBuild || !existsSync(CESIUM_BUILD)) return;
      for (const d of CESIUM_DIRS) {
        cpSync(join(CESIUM_BUILD, d), join(outDir, "cesium", d), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), cesiumAssets()],
  // Load the shared .env from the project root (one level up) so VITE_* keys
  // defined there (OpenWeatherMap, MapTiler, …) are available to the frontend.
  envDir: "..",
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
      "/ws": {
        target: "ws://localhost:8000",
        ws: true,
      },
    },
  },
  build: {
    // Keep production source private by default. Enable hidden maps explicitly for
    // a future error-monitoring upload pipeline instead of serving public .map files.
    sourcemap: false,
    outDir: "dist",
  },
});
