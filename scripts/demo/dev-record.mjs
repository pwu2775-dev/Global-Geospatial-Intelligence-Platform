// 录制模式开发服务器（5174）：行为与普通开发版相同，只额外记录发往后端的 GET 请求，
// 供生成演示快照清单。API 走 vite 代理（/api → 8000）。
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const env = { ...process.env, VITE_DEMO_RECORD: "1", VITE_API_BASE_URL: "/api/v1" };
spawn("npx", ["vite", "--host", "127.0.0.1", "--port", "5174", "--strictPort"], { cwd: join(root, "frontend"), env, stdio: "inherit", shell: true })
  .on("exit", (c) => process.exit(c ?? 0));
