// 在线 Demo 前端构建：演示模式（VITE_DEMO=1）→ 拷入快照 → 清理超大文件 → 密钥扫描 → 写 _headers。
//
// 与 desktop/scripts/build-frontend.mjs 同理：frontend/vite.config.js 设了 envDir: ".."，构建会读仓库根 .env
// 里所有 VITE_* 并写进 JS。这里把根 .env 出现的每个 VITE_* 都置空（进程环境变量优先于 .env，空字符串也算），
// 只设演示模式与同源 API 前缀。演示模式下前端不发 /api/v1 请求，VITE_API_BASE_URL 只用于拼快照路径前缀。
//
// 用法（仓库根）：node scripts/demo/build-demo.mjs [--data build/demo-data] [--skip-build] [--skip-typecheck]
//   --data            快照目录（snapshot.py 的 --out），拷到 dist-demo/demo-data
//   --skip-build      跳过 vite，只做拷贝 / 清理 / 扫描 / _headers（调试用）
//   --skip-typecheck  跳过 tsc -b 只跑 vite build（vite 用 esbuild 转译，不做类型检查；CI 里不要用）
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, cpSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DIST = join(root, "frontend", "dist-demo");
const CLOUDFLARE_MAX_FILE = 25 * 1024 * 1024;
const CLOUDFLARE_MAX_FILES = 20000;

function parseArgs(argv) {
  const out = { data: join(root, "build", "demo-data"), skipBuild: false, skipTypecheck: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--data") out.data = join(root, argv[++i]);
    else if (a === "--skip-build") out.skipBuild = true;
    else if (a === "--skip-typecheck") out.skipTypecheck = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

function step(text) { console.log(`\n== ${text}`); }
function fail(msg) { console.error(`\n[build-demo] 失败：${msg}`); process.exit(1); }

const args = parseArgs(process.argv.slice(2));

// 1. 构建
if (!args.skipBuild) {
  step("构建演示版前端（VITE_DEMO=1）");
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
  env.VITE_DEMO = "1";
  if (!env.NODE_OPTIONS) env.NODE_OPTIONS = "--max-old-space-size=6144";
  const cleared = Object.keys(env).filter((k) => k.startsWith("VITE_") && env[k] === "");
  console.log(`cleared ${cleared.join(", ") || "(none)"}; VITE_API_BASE_URL=/api/v1; VITE_DEMO=1`);

  if (existsSync(DIST)) rmSync(DIST, { recursive: true, force: true });
  // 不走 npm run build：它不会把 --outDir 传给 vite。先 tsc -b（与 npm run build 一致），再 vite build --outDir dist-demo
  if (!args.skipTypecheck) {
    const tsc = spawnSync("npx", ["tsc", "-b"], { cwd: join(root, "frontend"), env, stdio: "inherit", shell: true });
    if (tsc.status !== 0) fail("tsc -b 失败（frontend/src 有类型错误；只想验证打包流程可加 --skip-typecheck）");
  }
  const r = spawnSync("npx", ["vite", "build", "--outDir", "dist-demo", "--emptyOutDir"], {
    cwd: join(root, "frontend"), env, stdio: "inherit", shell: true,
  });
  if (r.status !== 0) fail("vite build 失败");
}
if (!existsSync(join(DIST, "index.html"))) fail(`${DIST} 里没有 index.html`);

// 2. 拷入快照
step(`拷入快照 ${relative(root, args.data)} → dist-demo/demo-data`);
if (!existsSync(args.data)) {
  fail(`快照目录不存在：${args.data}（先跑 scripts/demo/snapshot.py，或用 --data 指定）`);
}
rmSync(join(DIST, "demo-data"), { recursive: true, force: true });
cpSync(args.data, join(DIST, "demo-data"), { recursive: true });
if (!existsSync(join(DIST, "demo-data", "_meta.json"))) {
  fail(`${args.data} 里没有 _meta.json：不是 snapshot.py 的输出目录？`);
}

// 首页介绍区与项目介绍弹窗配图（docs/images + scripts/demo/assets/showcase-photos → dist-demo/showcase）
rmSync(join(DIST, "showcase"), { recursive: true, force: true });
cpSync(join(root, "docs", "images"), join(DIST, "showcase"), { recursive: true });
const showcasePhotosDir = join(root, "scripts", "demo", "assets", "showcase-photos");
if (!existsSync(showcasePhotosDir)) {
  fail(`缺少演示配图目录：${relative(root, showcasePhotosDir)}`);
}
for (const name of readdirSync(showcasePhotosDir)) {
  if (!/\.(webp|avif|jpe?g|png)$/i.test(name)) continue;
  cpSync(join(showcasePhotosDir, name), join(DIST, "showcase", name));
}
const requiredShowcase = [
  "frame-live-map.webp",
  "frame-tokyo-3d.webp",
  "frame-ai-agent.webp",
  "frame-tsunami.webp",
  "photo-iss-aurora.webp",
  "photo-cyclone-iss.webp",
  "photo-landsat-ice.webp",
  "shot-maritime-singapore.jpg",
  "shot-cesium-night-lights.jpg",
  "shot-cesium-everest.jpg",
  "shot-solar-overview.jpg",
];
for (const req of requiredShowcase) {
  const p = join(DIST, "showcase", req);
  if (!existsSync(p)) fail(`缺少演示配图：showcase/${req}`);
  const mb = statSync(p).size / 1024 / 1024;
  if (mb > 2) fail(`演示配图过大（${mb.toFixed(2)} MiB > 2 MiB）：showcase/${req}`);
}

// 记录哪些端点有快照（前端据此给「快照里没有数据」的图层预先标灰，而不是等用户打开后才发现没反应）
{
  const avail = [];
  const scan = (dir, rel) => {
    const names = readdirSync(dir);
    if (rel && names.some((n) => n.endsWith(".json"))) avail.push(rel);
    for (const n of names) if (statSync(join(dir, n)).isDirectory()) scan(join(dir, n), `${rel}/${n}`);
  };
  scan(join(DIST, "demo-data"), "");
  const metaFile = join(DIST, "demo-data", "_meta.json");
  const meta = JSON.parse(readFileSync(metaFile, "utf8"));
  meta.available_paths = avail.sort();
  writeFileSync(metaFile, JSON.stringify(meta, null, 2));
  console.log(`可用端点 ${avail.length} 个`);
}

// 条款页（隐私政策 / 服务条款）与演示站专用的轻量首页视频
cpSync(join(root, "scripts", "demo", "assets", "legal"), DIST, { recursive: true });
cpSync(join(root, "scripts", "demo", "assets", "media"), join(DIST, "media"), { recursive: true });
// 演示站只用轻量视频，删掉完整版的大视频（省 46 MB 上传，也避免被误加载）
for (const f of ["landing-loop.av1.webm", "landing-loop.webm", "landing-loop.mp4", "landing-loop.optimized.mp4", "landing-loop.optimized.webm"]) {
  rmSync(join(DIST, "media", f), { force: true });
}

// 太阳系行星贴图（Solar System Scope，CC BY 4.0）：完整版从后端按需下载，演示站随站点发布
cpSync(join(root, "scripts", "demo", "assets", "solar-textures"), join(DIST, "solar", "textures"), { recursive: true });

// 3. 删除超过 Cloudflare 单文件上限（25 MiB）的文件。
//    landing-loop.webm（约 95 MiB，VP9）与 landing-loop.mp4（约 131 MiB）会被删；首页 <video> 的 <source>
//    列表第一位是 AV1 版 landing-loop.av1.webm（约 21 MiB，在限内），浏览器支持 AV1 就用它，所以删掉后
//    首页不会报错。不支持 AV1 的浏览器会退到 poster 图。
step("删除超过 25 MiB 的文件");
const removed = [];
for (const p of walk(DIST)) {
  if (statSync(p).size > CLOUDFLARE_MAX_FILE) {
    removed.push(`${relative(DIST, p)}  ${(statSync(p).size / 1024 / 1024).toFixed(1)} MiB`);
    rmSync(p, { force: true });
  }
}
console.log(removed.length ? removed.join("\n") : "(none)");
if (!existsSync(join(DIST, "media", "landing-loop.demo.webm"))) {
  fail("缺少 media/landing-loop.demo.webm：删掉大文件后首页 <video> 没有可用 source");
}

// 4. 文件数上限
step("统计文件数");
const files = walk(DIST);
console.log(`${files.length} files, ${(files.reduce((n, p) => n + statSync(p).size, 0) / 1024 / 1024).toFixed(0)} MiB`);
if (files.length > CLOUDFLARE_MAX_FILES) fail(`文件数 ${files.length} 超过 Cloudflare Pages 上限 ${CLOUDFLARE_MAX_FILES}`);

// 5. 密钥扫描（与 desktop/scripts/build.ps1 同等规则）
//    a) 产物里不能有 localhost:8000
//    b) 根 .env 里 KEY/TOKEN/SECRET/PASSWORD 类 VITE_* 的值（长度 ≥ 8）不能出现在产物里
step("密钥扫描");
const scanTargets = files.filter((p) => /\.(js|css|html|json|webmanifest|txt|map)$/.test(p));
const envFile = join(root, ".env");
const secrets = [];
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(VITE_[A-Za-z0-9_]+)\s*=\s*"?([^"#]*)"?/);
    if (!m) continue;
    const [, name, raw] = m;
    const value = raw.trim();
    if (/KEY|TOKEN|SECRET|PASSWORD/.test(name) && value.length >= 8) secrets.push([name, value]);
  }
}
let leak = null;
outer: for (const p of scanTargets) {
  const text = readFileSync(p, "utf8");
  if (text.includes("localhost:8000")) { leak = `${relative(DIST, p)} 含 localhost:8000`; break; }
  for (const [name, value] of secrets) {
    if (text.includes(value)) { leak = `${relative(DIST, p)} 含根 .env 中 ${name} 的值`; break outer; }
  }
}
if (leak) fail(`密钥扫描命中：${leak}（值不显示）`);
console.log(`扫描 ${scanTargets.length} 个文件；检查了 ${secrets.length} 个密钥类变量；未发现开发地址或密钥`);

// 多语言入口：/en/ 与 /ja/ 是同一个单页应用的副本，只替换 <head> 里的标题 / 描述 / 分享卡片 / canonical，
// 并在应用启动前把界面语言预设成该语言（用户手动选择过语言则尊重其选择）。让搜索引擎按语言收录各自的标题与描述。
step("生成多语言入口 /en/ 与 /ja/");
{
  const base = readFileSync(join(DIST, "index.html"), "utf8");
  const L = {
    en: {
      lang: "en", locale: "en_US", ui: "en", path: "/en/",
      title: "GGIP - Global Geospatial Intelligence Platform | Open-source 2D / 3D globe",
      desc: "GGIP is an open-source global geospatial intelligence platform: aircraft, ships, satellites, weather, disasters, news, energy and the solar system, with dozens of public data sources linked on one 2D / 3D globe. Free online demo, no install.",
      ogTitle: "GGIP - Global Geospatial Intelligence Platform",
      ogDesc: "Aircraft, ships, satellites, weather, disasters, news and the solar system on one 2D / 3D globe. Open source, with a free online demo.",
      kw: "GGIP,geospatial intelligence,OSINT,open source,3D globe,flight tracker,ship tracker,satellite,weather,disasters,solar system",
    },
    ja: {
      lang: "ja", locale: "ja_JP", ui: "ja", path: "/ja/",
      title: "GGIP - 地理空間インテリジェンス・プラットフォーム | オープンソースの 2D / 3D 地球",
      desc: "GGIP はオープンソースの地理空間インテリジェンス・プラットフォームです。航空機、船舶、衛星、気象、災害、ニュース、エネルギー、太陽系など数十の公開データソースを 2D / 3D 地球上で連携させます。インストール不要のオンラインデモあり。",
      ogTitle: "GGIP - 地理空間インテリジェンス・プラットフォーム",
      ogDesc: "航空機、船舶、衛星、気象、災害、ニュース、太陽系の公開データを 2D / 3D 地球に重ねて表示。オープンソース、オンラインデモあり。",
      kw: "GGIP,地理空間インテリジェンス,OSINT,オープンソース,3D 地球,航空機追跡,船舶追跡,衛星,気象,災害,太陽系",
    },
  };
  const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  for (const [code, v] of Object.entries(L)) {
    let h = base;
    const set = (re, rep) => { if (!re.test(h)) fail(`多语言入口：index.html 里找不到 ${re}`); h = h.replace(re, rep); };
    set(/<html lang="[^"]*">/, `<html lang="${v.lang}">`);
    set(/<title>[^<]*<\/title>/, `<title>${v.title}</title>`);
    set(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${attr(v.desc)}" />`);
    set(/<meta name="keywords" content="[^"]*" \/>/, `<meta name="keywords" content="${attr(v.kw)}" />`);
    set(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="https://ggip.dpdns.org${v.path}" />`);
    set(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${attr(v.ogTitle)}" />`);
    set(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${attr(v.ogDesc)}" />`);
    set(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="https://ggip.dpdns.org${v.path}" />`);
    set(/<meta property="og:locale" content="[^"]*" \/>/, `<meta property="og:locale" content="${v.locale}" />`);
    set(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${attr(v.ogTitle)}" />`);
    set(/<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${attr(v.ogDesc)}" />`);
    // 应用启动前预设界面语言（手动选择过的不覆盖）
    const boot = `<script>try{var k="ggip-locale",r=localStorage.getItem(k),m=r&&JSON.parse(r).state&&JSON.parse(r).state.manual;if(!m)localStorage.setItem(k,JSON.stringify({state:{language:"${v.ui}",manual:false},version:0}))}catch(e){}</script>`;
    set(/<head>/, `<head>\n    ${boot}`);
    mkdirSync(join(DIST, code), { recursive: true });
    writeFileSync(join(DIST, code, "index.html"), h);
  }
}

// 6. _headers：缓存策略与 Early Hints。
//   · 首页每次回源校验（部署后立刻生效），带 Link: rel=preload 让 Cloudflare 发 103 Early Hints，浏览器在拿到 HTML 前就开始下入口脚本 / 样式
//   · assets/ 带内容哈希，永久缓存；cesium / solar / geoid / showcase / media 等无哈希静态资源缓存 30 天
//   · demo-data 快照 10 分钟新鲜 + 一天内允许先用旧的再后台刷新（快照每 3 小时更新一次）
step("写 _headers");
const indexHtml = readFileSync(join(DIST, "index.html"), "utf8");
const preload = [];
for (const m of indexHtml.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)) preload.push(`<${m[1]}>; rel=modulepreload`);
for (const m of indexHtml.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)) preload.push(`<${m[1]}>; rel=modulepreload`);
for (const m of indexHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"/g)) preload.push(`<${m[1]}>; rel=preload; as=style`);
const headerLines = ["/", "  Cache-Control: public, max-age=0, must-revalidate"];
for (const l of preload.slice(0, 8)) headerLines.push(`  Link: ${l}`);
headerLines.push(
  "",
  "/privacy",
  "  Cache-Control: public, max-age=3600",
  "/terms",
  "  Cache-Control: public, max-age=3600",
  "",
  "/demo-data/*",
  "  Cache-Control: public, max-age=600, stale-while-revalidate=86400",
  "",
  "/assets/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "",
);
for (const dir of ["cesium", "solar", "geoid", "showcase", "media", "stars"]) {
  headerLines.push(`/${dir}/*`, "  Cache-Control: public, max-age=2592000", "");
}
for (const f of ["/og-image.jpg", "/favicon.ico", "/ggip-favicon.svg", "/ggip-apple-touch-icon.png"]) {
  headerLines.push(f, "  Cache-Control: public, max-age=604800", "");
}
writeFileSync(join(DIST, "_headers"), headerLines.join("\n"));

console.log(`\n[build-demo] 完成 → ${relative(root, DIST)}；删除 ${removed.length} 个大文件`);
