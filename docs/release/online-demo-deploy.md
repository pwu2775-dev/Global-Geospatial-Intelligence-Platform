# 在线 Demo 部署调研（无服务器、自有域名）

- 调研日期：2026-12-01
- 目标：公开一个在线 Demo，访客打开网址就能看一部分功能；用自己的域名；不租服务器。

---

## 一、结论

**可以做，推荐 Cloudflare Pages。** 做法是「静态前端 + 定时数据快照」：

- 前端照常构建成静态文件，放到 Cloudflare Pages。
- 后端不上线。GitHub Actions 定时（比如每 2 小时）在 GitHub 的临时机器上把后端跑起来，按清单调一批接口，把结果存成 JSON 文件，跟前端一起发布。
- 前端用「演示模式」构建：原本发往 `/api/v1/...` 的请求，改去读这些 JSON；清单之外的接口统一显示「在线演示不提供此功能，请下载完整版」。

这样全程没有自己的服务器：托管是 Cloudflare，定时任务跑在 GitHub Actions 上（公开仓库免费），数据是「几小时前的快照」，不是实时数据。

GitHub Pages 也能做，但流量上限和大文件这两点不如 Cloudflare（见第三节）。

---

## 二、为什么不能直接把现在的前端挂上去

前端所有数据都走后端 `/api/v1`（`frontend/src/api/client.ts` 里的 `VITE_API_BASE_URL`），前端代码里引用了约 **277 个接口路径**，后端有 93 个接口模块。只上传前端，地图底图和三维地球能显示，但几乎所有图层、面板都会报「不可用」。

后端也没法搬上「无服务器」平台：
- 它是 FastAPI 常驻进程，依赖 numpy、scipy、shapely、skyfield 等科学计算库，有内存缓存、WebSocket、后台任务。
- Cloudflare Workers 的单次请求 CPU 时间、内存和包体积都有严格上限，把整个后端改写成 Workers 等于重写，不现实。

所以只能「用快照代替实时后端」。

---

## 三、平台对比（官方文档，2026-12-01 查证）

| | Cloudflare Pages（推荐） | GitHub Pages |
|---|---|---|
| 单文件上限 | **25 MiB** | 仓库内文件 100 MB（git 限制） |
| 文件数 | 免费版 20,000 个/站点 | 无明确限制 |
| 站点总大小 | 无总量限制 | **1 GB** |
| 流量 | 免费版不按流量计费 | **软上限 100 GB/月**，超了 GitHub 可能限流或发邮件 |
| 自有域名 + HTTPS | 支持，证书自动签发 | 支持，证书自动签发 |
| 部署方式 | `wrangler pages deploy` 直接上传，或连接 GitHub 仓库自动构建（免费版每月 500 次构建） | GitHub Actions 发布 |

**本项目的实际数据**：前端构建产物约 **360 MB、1506 个文件**。
- 文件数远低于 20,000，没问题。
- 首页循环视频 `landing-loop.webm` 有 **约 95 MiB**，超过 Cloudflare 的 25 MiB 单文件上限。同目录下的 AV1 版 `landing-loop.av1.webm` 约 21.8 MiB，在限制内。演示版只带 AV1 版，或者把视频放到 Cloudflare R2（对象存储，免费额度 10 GB，也不需要服务器）。
- 一位访客打开首页并进入三维地球，大约要下载几十 MB。按 GitHub Pages 每月 100 GB 的软上限算，大约几千次访问就会碰到。这是选 Cloudflare 的主要原因。

---

## 四、演示版能看什么、不能看什么

**能看（前端本地计算或快照足够）**
- 二维地图、三维地球、太阳系工作区的全部视觉效果与交互：太阳系 119 个组件文件里只有 10 个调后端。
- 地震、灾害、新闻、要闻、气旋、空间天气、航天发射等「全局列表型」数据：用快照，界面上标明快照时间。
- 选定几个城市或区域的气象、航班、船舶快照（只能预录固定范围，拖到别处就没有数据）。
- 推演：预录一两个示例场景（比如一次地震、一次海啸），可以播放，不能自定义参数。

**不能看（需要实时后端或密钥）**
- AI 助手对话、AI 简报（要模型密钥）；MCP 接入。
- 任意地点的实时查询（Overpass 地物查询、任意点气象、路线规划、自定义推演）。
- 区域数据导出、影像拼接、本地数据下载、设置同步。
- 依赖个人密钥的图层（密钥绝不能打进演示版）。

---

## 五、数据条款与风险（必须先过）

1. **不是所有数据都能公开转发。** 快照等于把第三方数据重新发布出去，每个进快照的数据源都要核对许可：
   - **OpenSky**：在线产品运营性使用需要书面许可，演示版不收录；航班改用社区 ADS-B 源。
   - **ACLED**：条款不允许，不收录（它本来就已退出 MCP）。
   - **Blitzortung**：仅限非商业使用，要不要收录需要你决定。
   - 其余数据源逐个核对，只收录许可明确允许转载的。
2. **敏感图层默认关闭或不收录**：台海周边军事活动、乌克兰战线等（理由见 `competitor-analysis-2026-11-27.md` 第 230 行附近）。
3. **中国大陆访问**：`*.pages.dev` 和 `github.io` 在大陆的可达性都不稳定，绑定自有域名会好一些，但我没实测。另外，面向社会公开的地图在大陆有审图要求。Demo 托管在境外，页面上注明「演示用途、非官方地图」。
4. **密钥**：快照在 GitHub Actions 里生成，需要密钥的源用 GitHub Secrets 注入，只在生成快照时使用；前端产物沿用 `desktop/scripts/build-frontend.mjs` 的密钥扫描，确保任何密钥都不会进入静态文件。

---

## 六、实施步骤（估算）

| 步骤 | 内容 | 工作量 |
|---|---|---|
| 1 | 前端「演示模式」：axios 适配器把 `/api/v1/路径?参数` 映射到 `/demo-data/路径/参数哈希.json`；未收录接口返回统一提示；顶栏加「在线演示 · 数据快照于 XX:XX」标识；隐藏密钥、AI、导出等入口 | 中 |
| 2 | 快照清单与生成脚本：列出要预录的接口和参数（含几个固定城市和区域），脚本启动后端、逐个调用、写出 JSON，并按第五节过滤数据源 | 中 |
| 3 | GitHub Actions：定时（建议每 2–3 小时）生成快照 → 构建演示版前端 → `wrangler pages deploy` 发布 | 小 |
| 4 | Cloudflare：建 Pages 项目、绑定自有域名（域名 DNS 托管在 Cloudflare 最方便，可以用根域名；托管在别处就用子域名加 CNAME）、配置 API Token 到 GitHub Secrets | 小，需要你本人操作账号 |
| 5 | 视频：演示版只带 AV1 版，或者放到 R2 | 小 |
| 6 | 预录示例推演场景 | 小 |

需要你本人做的：注册或登录 Cloudflare、添加域名、生成部署用的 API Token 并存进 GitHub 仓库的 Secrets。这些涉及你的账号，我不能代办。

---

## 七、可选的第二阶段

如果以后想让少数几项变成真正实时，可以加一个 **Cloudflare Worker**。Worker 是按请求运行的无服务器函数，免费版每天 10 万次请求，不算租服务器。用它代理几个不需要密钥、只是浏览器跨域受限的数据源，比如新闻 RSS 和地震列表，并在边缘缓存几分钟。只做转发和缓存，不搬后端逻辑。

---

## 参考

- [Cloudflare Pages 限制](https://developers.cloudflare.com/pages/platform/limits)
- [Cloudflare Pages 文件数上限调整（2026-01）](https://developers.cloudflare.com/changelog/2026-01-23-pages-file-limit-increase/)
- [Cloudflare Workers 限制](https://developers.cloudflare.com/workers/platform/limits)
- [Workers 静态资源上限调整（2025-09）](https://developers.cloudflare.com/changelog/2025-09-02-increased-static-asset-limits/)
- [GitHub Pages 限制](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

---

## 八、运行手册

### 8.1 本地试跑快照与构建

前提：后端已在 `http://127.0.0.1:8000` 运行（开发模式即可，不需要额外密钥），Python 3.11 装了 `httpx`，前端 `npm ci` 已装好。

```bash
# 1. 测试（文件名规则逐条对拍 scripts/demo/key-vectors.json、拒收清单、端到端）
py -3.11 -m pytest -q scripts/demo

# 2. 对正在运行的后端抓快照（只发 GET；输出到 build/demo-data，含 _meta.json）
py -3.11 scripts/demo/snapshot.py --base http://127.0.0.1:8000/api/v1 \
    --manifest scripts/demo/manifest.json --out build/demo-data

# 3. 构建演示版前端 → frontend/dist-demo（会清空该目录；拷入快照、删 >25 MiB 文件、密钥扫描、写 _headers）
node scripts/demo/build-demo.mjs                  # 快照目录缺省 build/demo-data
node scripts/demo/build-demo.mjs --data 别的目录   # 指定快照目录
node scripts/demo/build-demo.mjs --skip-build     # 跳过 vite，只重做后处理（调试用）
node scripts/demo/build-demo.mjs --skip-typecheck # 跳过 tsc -b（仅本地验证打包流程，CI 不要用）
```

本地预览演示版：`npx vite preview --outDir dist-demo`（在 `frontend/` 下），或任意静态服务器指向 `frontend/dist-demo`。`_headers` 是 Cloudflare 的文件，本地预览时不会生效。

退出码约定：`snapshot.py` 全部失败才返回非 0（部分失败写进 `_meta.json` 的 `failed`，正常返回 0）；`build-demo.mjs` 任一步失败（tsc / vite / 缺 AV1 视频 / 超 20,000 文件 / 密钥扫描命中）立即非 0 退出。

清单与拒收：
- 要多录一个接口，在 `scripts/demo/manifest.json` 加一条，`params` 里每个 value 都是字符串，空值会被丢弃；同一路径不同参数会生成不同文件。
- 不收录的源在 `scripts/demo/snapshot.py` 的 `DENYLIST`（正则），命中即不调用、写进 `_meta.json` 的 `excluded`。清单里的条目和真实请求参数都会过一遍拒收。
- `/macro/live` 聚合了 OpenSky 航班计数，已在拒收清单；`/macro/live/feed` 与 `/macro/live/alerts` 不含 OpenSky，可以收录。

### 8.2 Cloudflare 侧（需要你本人操作）

1. **建 Pages 项目**：Cloudflare Dashboard → Workers & Pages → Create → Pages → **Direct Upload**（不要连 GitHub 仓库，本项目用 `wrangler pages deploy` 直接上传），项目名填 `ggip-demo`。第一次部署前项目可以不存在：`wrangler pages deploy --project-name=ggip-demo` 会自动创建。
2. **绑定自有域名**：项目 → Custom domains → Set up a custom domain → 填 `ggip.dpdns.org`。域名 `dpdns.org` 的 DNS 已托管在 Cloudflare，会自动加 CNAME 记录并签发证书；如果根域名不在同一个 Cloudflare 账户下，就在 DNS 里手动加一条 CNAME 指向 `ggip-demo.pages.dev`，并开代理（橙色云朵）。
3. **建 API Token**：My Profile → API Tokens → Create Token → 用 **Custom token**，权限给最小集：

   | 权限类型 | 权限 | 作用范围 |
   |---|---|---|
   | Account | Cloudflare Pages | **Edit** |
   | User | User Details | Read（`wrangler whoami` 要用） |

   Account Resources 选具体账户，不要选 All accounts；Client IP Filtering 可按需限制到 GitHub Actions 的 IP 段（可选）。TTL 建议设一个，到期前在 Secrets 里换新值。

4. **记下 Account ID**：Dashboard 右侧 / Workers & Pages 概览页的 Account ID（32 位十六进制）。

### 8.3 GitHub 侧

1. 仓库 → Settings → Secrets and variables → Actions → **New repository secret**，加两个：
   - `CLOUDFLARE_API_TOKEN`：上一步生成的 Token
   - `CLOUDFLARE_ACCOUNT_ID`：上一步记下的 Account ID
2. 第一次发布：Actions → **demo** → Run workflow（手动触发一次，确认整条流水线跑通；之后 `.github/workflows/demo.yml` 里的 `schedule` 每 3 小时自动跑）。
3. 仓库 Settings → Actions → General → Workflow permissions 建议选 **Read repository contents and packages permissions**（工作流只声明了 `contents: read`）。

### 8.4 流水线做了什么、可能在哪里失败

`demo.yml` 的步骤：checkout（不做 LFS 检出，两个大视频反正会被删）→ 装 `backend/requirements.txt` → 后台起 uvicorn → 轮询 `/api/v1/health` → `snapshot.py` → 停后端 → `npm ci` → `build-demo.mjs` → `npx wrangler@4 pages deploy frontend/dist-demo --project-name=ggip-demo --branch=main`。`concurrency: demo` 防止两次运行重叠。

- **后端起不来**：看 artifact `demo-meta` 里的 `uvicorn.log`。runner 上没有任何 `.env`，缺密钥的源只会让对应接口失败，不会让进程挂掉。
- **快照部分失败**：`_meta.json` 的 `failed` 会列出路径与原因（上游超时、HTTP 5xx 等），下一次定时运行会重试，不需要人工介入。
- **密钥扫描失败**：只在根 `.env` 有密钥类变量、且值进了产物时发生。runner 上没有 `.env`，所以 CI 里一般不会出现；本地出现就说明 `VITE_*` 置空逻辑失效，不要绕过。
- **`--branch=main`**：Cloudflare Pages 把 `main` 分支当作生产环境，自定义域名 `ggip.dpdns.org` 只绑定到生产分支；换分支名域名就不会更新。

### 8.5 已知限制

- 快照是「几小时前」的数据，前端顶栏会显示快照时间（`_meta.json` 的 `generated_at`）。
- 不支持 AV1 的浏览器首页没有循环视频，只显示 `landing-loop.jpg` 海报（VP9 / mp4 版都超过单文件上限被删）。要给这些浏览器也带视频，把 `landing-loop.optimized.webm`（约 12.5 MiB，720p VP9）当作回退 source 即可，需要改 `frontend/src/components/Landing/LandingPage.tsx` 的 `<source>` 列表。
- `/space/satellites` 全分组（6 组）在 60 秒超时内偶尔拉不完（要从 Celestrak 逐组取 TLE），`failed` 里看到它属正常；默认分组（`stations,gnss`）一般都能成功。
