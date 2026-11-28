// 桌面版前端构建：不把开发用的根 .env 打进安装包。
//
// frontend/vite.config.js 设了 envDir: ".."，构建会读仓库根 .env 里所有 VITE_* 变量并写进 JS：
//   - VITE_API_BASE_URL=http://localhost:8000/api/v1 会让桌面版去请求开发后端（随机端口的内置后端收不到请求）；
//   - VITE_MAPTILER_API_KEY 等是个人密钥，会随安装包公开。
// Vite 中进程环境变量优先于 .env（空字符串也算），所以这里把根 .env 出现的每个 VITE_* 都置空，
// 只把 API 地址设为同源相对路径。用户的密钥在桌面版「密钥」面板里填，由后端保存。
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = { ...process.env };

for (const file of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  const p = join(root, file);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?(VITE_[A-Za-z0-9_]+)\s*=/);
    if (m) env[m[1]] = "";
  }
}
env.VITE_API_BASE_URL = "/api/v1";

const cleared = Object.keys(env).filter((k) => k.startsWith("VITE_") && env[k] === "");
console.log(`desktop frontend build: cleared ${cleared.join(", ") || "(none)"}; VITE_API_BASE_URL=/api/v1`);

const r = spawnSync("npm", ["run", "build"], { cwd: join(root, "frontend"), env, stdio: "inherit", shell: true });
process.exit(r.status ?? 1);
