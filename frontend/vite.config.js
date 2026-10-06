import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
// ── Cesium 静态资源（不引入第三方插件）──────────────────────────────────────────
// Cesium 运行时需要 Workers/Assets/ThirdParty/Widgets，以 CESIUM_BASE_URL（"/cesium/"）提供。
// dev：中间件把 /cesium/* 映射到 node_modules/cesium/Build/Cesium/*；build：复制到 dist/cesium/。
var CESIUM_BUILD = resolve(__dirname, "node_modules/cesium/Build/Cesium");
var CESIUM_DIRS = ["Workers", "Assets", "ThirdParty", "Widgets"];
var CESIUM_MIME = {
    ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
    ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml", ".wasm": "application/wasm", ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json", ".xml": "application/xml", ".html": "text/html", ".woff": "font/woff",
    ".woff2": "font/woff2", ".ktx2": "image/ktx2", ".bin": "application/octet-stream",
};
function cesiumAssets() {
    var outDir = "dist";
    var isBuild = false;
    return {
        name: "ggip-cesium-assets",
        // 只有真正的 vite build 才复制：vitest 关闭时也会触发 closeBundle（outDir 是占位的 dummy 目录）
        configResolved: function (cfg) { outDir = resolve(cfg.root, cfg.build.outDir); isBuild = cfg.command === "build"; },
        configureServer: function (server) {
            server.middlewares.use("/cesium", function (req, res, next) {
                var _a, _b;
                var rel = normalize(decodeURIComponent(((_a = req.url) !== null && _a !== void 0 ? _a : "/").split("?")[0])).replace(/^([\/])+/, "");
                var file = join(CESIUM_BUILD, rel);
                // 防目录穿越：必须仍在 Cesium Build 目录内
                if (!file.startsWith(CESIUM_BUILD) || !existsSync(file) || !statSync(file).isFile())
                    return next();
                res.setHeader("Content-Type", (_b = CESIUM_MIME[extname(file).toLowerCase()]) !== null && _b !== void 0 ? _b : "application/octet-stream");
                createReadStream(file).pipe(res);
            });
        },
        closeBundle: function () {
            if (!isBuild || !existsSync(CESIUM_BUILD))
                return;
            for (var _i = 0, CESIUM_DIRS_1 = CESIUM_DIRS; _i < CESIUM_DIRS_1.length; _i++) {
                var d = CESIUM_DIRS_1[_i];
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
