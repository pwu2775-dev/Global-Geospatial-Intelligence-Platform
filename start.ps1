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

# 选一个真正能运行的 Python 3.11+。不能只用 Get-Command python：Windows 的
# "应用执行别名"会放一个商店占位用的 python.exe，运行时静默退出（后端窗口一闪就空了）。
# 这里逐个试运行，优先选已装好 uvicorn/fastapi 的。
function Resolve-Python {
    $ErrorActionPreference = "Continue"
    $firstOk = $null
    foreach ($n in 'python3.11', 'python3.12', 'python3.13', 'python') {
        foreach ($c in @(Get-Command $n -All -ErrorAction SilentlyContinue)) {
            $v = & $c.Source --version 2>&1
            if ($LASTEXITCODE -ne 0 -or "$v" -notmatch '^Python 3\.(\d+)' -or [int]$Matches[1] -lt 11) { continue }
            & $c.Source -c "import uvicorn, fastapi" 2>$null 1>$null
            if ($LASTEXITCODE -eq 0) { return $c.Source }
            if (-not $firstOk) { $firstOk = $c.Source }
        }
    }
    return $firstOk
}
$PyExe = Resolve-Python
$global:LASTEXITCODE = 0
if (-not $PyExe) { Write-Host "    [错误] 未找到可用的 Python 3.11+（Windows 商店的 python.exe 占位程序不算），请先安装" -ForegroundColor Red; exit 1 }
Write-Ok ("Python : " + (& $PyExe --version 2>&1) + "  ($PyExe)")

$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node) { Write-Host "    [错误] 未找到 node，请先安装 Node.js 20+" -ForegroundColor Red; exit 1 }
Write-Ok ("Node   : " + (node --version 2>&1))

# 检查后端关键依赖是否就绪
$hasUvicorn = $false
try { & $PyExe -c "import uvicorn, fastapi" 2>$null; if ($?) { $hasUvicorn = $true } } catch {}
if (-not $hasUvicorn) {
    Write-Warn2 "未检测到 fastapi/uvicorn，正在安装后端依赖 (backend/requirements.txt) ..."
    Push-Location $Backend
    & $PyExe -m pip install -r requirements.txt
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

# 数据库探测：Alembic 是唯一建表权威（compose 的 postgres 容器只跑扩展初始化脚本），
# 所以本地直跑 uvicorn 前必须自己补一次 alembic upgrade head。连不上 DB 就跳过，
# 不阻断纯前端/无 DB 依赖接口的本地检查。
$dbReady = $false
if (-not $NoBackend) {
    Write-Head "数据库探测"
    # 探测/迁移预期会在无 DB 时失败——Windows PowerShell 有个经典坑：
    # $ErrorActionPreference = "Stop" 会把原生命令写到 stderr 的内容转成
    # 终止性错误，即使用 2>$null 重定向也压不住（转换发生在重定向生效之前）。
    # 这里临时切到 Continue，并用 try/finally 保证无论如何都会 Pop-Location
    # 和恢复原设置，不把用户留在 backend 目录里。
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    Push-Location $Backend
    try {
        & $PyExe -c "
import asyncio, sys
sys.path.insert(0, '.')
from app.config import settings
from sqlalchemy.ext.asyncio import create_async_engine

async def main():
    engine = create_async_engine(settings.database_url)
    try:
        async with engine.connect():
            pass
    finally:
        await engine.dispose()

asyncio.run(main())
" 2>$null 1>$null
        $probeOk = ($LASTEXITCODE -eq 0)
        if ($probeOk) {
            Write-Ok "数据库可连接，执行 alembic upgrade head ..."
            & $PyExe -m alembic upgrade head
            if ($LASTEXITCODE -eq 0) { $dbReady = $true; Write-Ok "迁移已是最新" }
            else { Write-Warn2 "alembic upgrade head 失败，DB 相关接口可能报错，其余功能不受影响" }
        } else {
            Write-Warn2 "无法连接数据库，跳过迁移（纯前端/无 DB 依赖接口不受影响）"
        }
    } finally {
        $global:LASTEXITCODE = 0   # 探测/迁移失败是预期分支，不应污染脚本整体退出码
        Pop-Location
        $ErrorActionPreference = $prevEAP
    }
}

# --- 启动后端 ---------------------------------------------------------------
if (-not $NoBackend) {
    Write-Head "启动后端  http://localhost:$Port"
    $beCmd = "Set-Location '$Backend'; " +
             "`$Host.UI.RawUI.WindowTitle = 'GGIP 后端 :$Port'; " +
             "& '$PyExe' -m uvicorn app.main:app --reload --host 0.0.0.0 --port $Port"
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
if (-not $NoBackend) {
    if ($dbReady) { Write-Host "   数据库      已连接 · 迁移已是最新" -ForegroundColor Green }
    else { Write-Host "   数据库      未连接（部分接口不可用，地图核心功能不受影响）" -ForegroundColor Yellow }
}
Write-Host "`n 停止：关闭弹出的两个窗口，或运行  .\stop.ps1" -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor DarkGray
