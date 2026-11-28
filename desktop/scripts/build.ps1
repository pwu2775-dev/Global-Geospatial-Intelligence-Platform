# GGIP 桌面版一键构建（Windows）：前端构建 → 后端冻结 → 组装资源 → Tauri 打 NSIS 安装包。
# 用法（仓库根目录）：powershell -ExecutionPolicy Bypass -File desktop/scripts/build.ps1 [-SkipFrontend] [-SkipBackend]
# 产物：desktop/src-tauri/target/release/bundle/nsis/GGIP_<版本>_x64-setup.exe
param(
    [switch]$SkipFrontend,
    [switch]$SkipBackend
)
$ErrorActionPreference = "Stop"
# requirements.txt 含中文注释，中文 Windows 上 pip 默认按 GBK 读会报错
$env:PYTHONUTF8 = "1"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$Desktop = Join-Path $Root "desktop"
$Build = Join-Path $Desktop "build"
$Stage = Join-Path $Build "stage"
$Venv = Join-Path $Build "venv"
$Py = Join-Path $Venv "Scripts\python.exe"

function Step($text) { Write-Host "`n== $text ==" -ForegroundColor Cyan }

# 1. 前端
if (-not $SkipFrontend) {
    Step "构建前端"
    # 不能直接 npm run build：会把根 .env 的开发地址和个人密钥打进安装包（见 build-frontend.mjs）
    node (Join-Path $PSScriptRoot "build-frontend.mjs")
    if ($LASTEXITCODE) { throw "前端构建失败" }
}

# 2. 后端（干净虚拟环境，只装 requirements.txt，避免把本机全局包带进去）
if (-not $SkipBackend) {
    Step "冻结后端"
    if (-not (Test-Path $Py)) {
        python -m venv $Venv
        & $Py -m pip install --no-cache-dir --disable-pip-version-check --upgrade pip
    }
    # --no-cache-dir：本机 pip 缓存损坏时会卡在 "Cache entry deserialization failed" 不动（遇到过两次）
    & $Py -m pip install --no-cache-dir --disable-pip-version-check -r (Join-Path $Root "backend\requirements.txt") pyinstaller
    if ($LASTEXITCODE) { throw "后端依赖安装失败" }
    & $Py -m PyInstaller (Join-Path $Desktop "backend.spec") --noconfirm `
        --distpath (Join-Path $Build "pyi-dist") --workpath (Join-Path $Build "pyi-work")
    if ($LASTEXITCODE) { throw "PyInstaller 失败" }
}

# 3. 组装 Tauri 资源
Step "组装资源"
if (Test-Path $Stage) { Remove-Item -Recurse -Force $Stage }
New-Item -ItemType Directory -Force $Stage | Out-Null
Copy-Item -Recurse (Join-Path $Build "pyi-dist\ggip-backend") (Join-Path $Stage "ggip-backend")
Copy-Item -Recurse (Join-Path $Root "frontend\dist") (Join-Path $Stage "frontend")
# 首页视频：WebView2 是 Chromium（内置 AV1 解码），只带 1080p AV1 版 landing-loop.av1.webm；
# VP9 版、mp4 兜底和 720p optimized 副本都是给网页版不支持 AV1 的浏览器用的，不打包
$media = Join-Path $Stage "frontend\media"
if (-not (Test-Path (Join-Path $media "landing-loop.av1.webm"))) { throw "缺少 landing-loop.av1.webm（首页视频 AV1 版）" }
Get-ChildItem $media -Filter "landing-loop*" -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -ne "landing-loop.av1.webm" -and $_.Extension -in ".webm", ".mp4" } | Remove-Item -Force
# 源文件（Illustrator 工程等）不进安装包
Get-ChildItem $Stage -Recurse -Include "*.ai" | Remove-Item -Force

# 安全检查：前端产物里不能有开发后端地址，也不能有根 .env 里任何 VITE_* 的值（个人密钥）
Step "检查安装包内容"
$assets = Get-ChildItem (Join-Path $Stage "frontend\assets") -Recurse -File -Include *.js, *.css, *.html
if ($assets | Select-String -SimpleMatch "localhost:8000" -List) { throw "前端产物里有 localhost:8000，桌面版会请求开发后端" }
$envFile = Join-Path $Root ".env"
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
        if ($line -match '^\s*(VITE_[A-Za-z0-9_]+)\s*=\s*"?([^"#]*)"?') {
            $name = $Matches[1]; $value = $Matches[2].Trim()
            # 只查密钥类变量；VITE_MAPLIBRE_STYLE 这类公开网址在代码里本来就有同样的默认值
            if ($name -match 'KEY|TOKEN|SECRET|PASSWORD' -and $value.Length -ge 8 -and ($assets | Select-String -SimpleMatch $value -List)) {
                throw "前端产物里包含根 .env 中 $name 的值，停止打包（值不显示）"
            }
        }
    }
}
Write-Host "未发现开发地址或 .env 中的值"

# 4. Tauri 打包
Step "打包安装程序"
Push-Location $Desktop
if (-not (Test-Path "node_modules")) { npm install }
npx tauri build
if ($LASTEXITCODE) { throw "Tauri 打包失败" }
Pop-Location

Get-ChildItem (Join-Path $Desktop "src-tauri\target\release\bundle\nsis\*.exe") |
    ForEach-Object { "{0}  {1:N0} MB" -f $_.FullName, ($_.Length / 1MB) }
