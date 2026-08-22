import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
    plugins: [react()],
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
