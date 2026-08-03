# ============================================================================
#  GGIP  停止本地开发服务
#  结束占用 8000(后端) 与 5173(前端) 端口的进程。
#  用法:  .\stop.ps1            停止默认端口
#         .\stop.ps1 -Port 8080 指定后端端口
# ============================================================================

param([int]$Port = 8000)

function Kill-Port($p, $label) {
    $conns = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if (-not $conns) { Write-Host "  端口 $p ($label)：无监听进程" -ForegroundColor DarkGray; return }
    $pids = $conns.OwningProcess | Sort-Object -Unique
    foreach ($procId in $pids) {
        try {
            $name = (Get-Process -Id $procId -ErrorAction Stop).ProcessName
            Stop-Process -Id $procId -Force -ErrorAction Stop
            Write-Host "  已停止 $label  端口 $p  PID $procId ($name)" -ForegroundColor Green
        } catch {
            Write-Host "  停止 PID $procId 失败：$($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
}

Write-Host "GGIP 停止服务 ..." -ForegroundColor Cyan
Kill-Port $Port "后端"
Kill-Port 5173  "前端"
Write-Host "完成。" -ForegroundColor Cyan
