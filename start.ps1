# ============================================================================
#  GGIP  Global Geospatial Intelligence Platform
#  本地开发一键启动脚本 (Windows / PowerShell)
#
#  用法:
#    .\start.ps1              启动后端(8000) + 前端(5173)，各占一个控制台窗口
#    .\start.ps1 -Install     启动前先安装/更新前端依赖 (npm install)
#    .\start.ps1 -NoFrontend  只启动后端
#    .\start.ps1 -NoBackend   只启动前端
#    .\start.ps1 -Port 8080   自定义后端端口
#
#  停止: 关闭弹出的两个控制台窗口，或运行 .\stop.ps1
# ============================================================================

param(
    [switch]$Install,
    [switch]$NoBackend,
    [switch]$NoFrontend,
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"
$Root     = $PSScriptRoot
$Backend  = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"

function Write-Head($msg) { Write-Host "`n>>> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "    $msg" -ForegroundColor Yellow }

Write-Host "============================================================" -ForegroundColor DarkGray
Write-Host " GGIP  全球地理信息平台  本地开发启动" -ForegroundColor White
Write-Host "============================================================" -ForegroundColor DarkGray

# --- 环境自检 ---------------------------------------------------------------
Write-Head "环境自检"

$py = (Get-Command python -ErrorAction SilentlyContinue)
if (-not $py) { Write-Host "    [错误] 未找到 python，请先安装 Python 3.11+" -ForegroundColor Red; exit 1 }
Write-Ok ("Python : " + (python --version 2>&1))

$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node) { Write-Host "    [错误] 未找到 node，请先安装 Node.js 20+" -ForegroundColor Red; exit 1 }
Write-Ok ("Node   : " + (node --version 2>&1))

# 检查后端关键依赖是否就绪
$hasUvicorn = $false
try { python -c "import uvicorn, fastapi" 2>$null; if ($?) { $hasUvicorn = $true } } catch {}
if (-not $hasUvicorn) {
    Write-Warn2 "未检测到 fastapi/uvicorn，正在安装后端依赖 (backend/requirements.txt) ..."
    Push-Location $Backend
    python -m pip install -r requirements.txt
    Pop-Location
}
Write-Ok "后端依赖就绪"

# 前端依赖
if ($Install -or -not (Test-Path (Join-Path $Frontend "node_modules"))) {
    Write-Warn2 "安装前端依赖 (npm install) ..."
    Push-Location $Frontend
    npm install
    Pop-Location
}
Write-Ok "前端依赖就绪"

# .env 提示
if (-not (Test-Path (Join-Path $Root ".env"))) {
    Write-Warn2 "根目录缺少 .env（可从 .env.example 复制）。缺少 API 密钥时部分图层将不可用，但地图仍可运行。"
}

# --- 启动后端 ---------------------------------------------------------------
if (-not $NoBackend) {
    Write-Head "启动后端  http://localhost:$Port"
    $beCmd = "Set-Location '$Backend'; " +
             "`$Host.UI.RawUI.WindowTitle = 'GGIP 后端 :$Port'; " +
             "python -m uvicorn app.main:app --reload --host 0.0.0.0 --port $Port"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $beCmd
    Write-Ok "后端窗口已启动 (uvicorn --reload)"
}

# --- 启动前端 ---------------------------------------------------------------
if (-not $NoFrontend) {
    Write-Head "启动前端  http://localhost:5173"
    $feCmd = "Set-Location '$Frontend'; " +
             "`$Host.UI.RawUI.WindowTitle = 'GGIP 前端 :5173'; " +
             "npm run dev"
    Start-Process powershell -ArgumentList "-NoExit", "-Command", $feCmd
    Write-Ok "前端窗口已启动 (vite)"
}

Write-Host "`n============================================================" -ForegroundColor DarkGray
Write-Host " 已启动。访问地址：" -ForegroundColor White
Write-Host "   前端界面    http://localhost:5173"            -ForegroundColor Green
Write-Host "   API 文档    http://localhost:$Port/docs"       -ForegroundColor Green
Write-Host "   健康检查    http://localhost:$Port/api/v1/health" -ForegroundColor Green
Write-Host "`n 停止：关闭弹出的两个窗口，或运行  .\stop.ps1" -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor DarkGray
