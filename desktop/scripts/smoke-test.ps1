# 安装包冒烟测试：静默安装 → 启动 → 等后端健康 → 检查页面与数据目录 → 关闭 → 确认无残留进程。
# 用法：powershell -ExecutionPolicy Bypass -File desktop/scripts/smoke-test.ps1 [-Uninstall]
param([switch]$Uninstall)
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$Setup = Get-ChildItem (Join-Path $Root "desktop\src-tauri\target\release\bundle\nsis\*-setup.exe") | Select-Object -First 1
$InstallDir = Join-Path $env:LOCALAPPDATA "GGIP"
$DataDir = Join-Path $env:APPDATA "GGIP"
$Out = Join-Path $Root "desktop\build\smoke-test.txt"
$log = New-Object System.Collections.Generic.List[string]
function Note($s) { $log.Add($s); Write-Host $s }

Note "setup: $($Setup.Name) ($([math]::Round($Setup.Length/1MB)) MB)"
# 仓库目录上有其他沙箱设置的显式 ACL，在仓库内直接运行 NSIS 安装器会报 "NSIS Error"，先复制到仓库外的临时目录
$TmpSetup = Join-Path $env:TEMP $Setup.Name
Copy-Item $Setup.FullName $TmpSetup -Force
$p = Start-Process $TmpSetup -ArgumentList "/S" -Wait -PassThru
Note "install exit: $($p.ExitCode)"
$exe = Get-ChildItem $InstallDir -Filter "*.exe" | Where-Object { $_.Name -notlike "uninstall*" } | Select-Object -First 1
Note "installed exe: $($exe.FullName)"
Note ("installed size: {0:N0} MB" -f ((Get-ChildItem $InstallDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB))

$t0 = Get-Date
Start-Process $exe.FullName
$port = $null
for ($i = 0; $i -lt 120 -and -not $port; $i++) {
    Start-Sleep -Milliseconds 500
    $be = Get-Process ggip-backend -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($be) {
        $c = Get-NetTCPConnection -OwningProcess $be.Id -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($c) {
            try { if ((Invoke-WebRequest "http://127.0.0.1:$($c.LocalPort)/api/v1/health" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200) { $port = $c.LocalPort } } catch {}
        }
    }
}
Note ("backend healthy on port {0} after {1:N1}s" -f $port, ((Get-Date) - $t0).TotalSeconds)
if ($port) {
    $r = Invoke-WebRequest "http://127.0.0.1:$port/" -UseBasicParsing
    Note "index: $($r.StatusCode) $($r.RawContentLength) bytes"
    $r = Invoke-WebRequest "http://127.0.0.1:$port/media/landing-loop.av1.webm" -UseBasicParsing -Method Head
    Note "landing video: $($r.StatusCode)"
}
Start-Sleep -Seconds 8
Note "data dir: $DataDir -> $((Get-ChildItem $DataDir -Name) -join ', ')"
Note "backend.log tail:"
Get-Content (Join-Path $DataDir "logs\backend.log") -Tail 6 | ForEach-Object { Note "  $_" }

# 第二次启动应只激活已有窗口，不再起后端
Start-Process $exe.FullName; Start-Sleep -Seconds 4
Note "backend processes after 2nd launch: $(@(Get-Process ggip-backend -ErrorAction SilentlyContinue).Count)"
Note "shell processes after 2nd launch: $(@(Get-Process $exe.BaseName -ErrorAction SilentlyContinue).Count)"

# 正常关闭窗口
Get-Process $exe.BaseName -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }
Start-Sleep -Seconds 4
Note "after close: shell=$(@(Get-Process $exe.BaseName -ErrorAction SilentlyContinue).Count) backend=$(@(Get-Process ggip-backend -ErrorAction SilentlyContinue).Count)"

if ($Uninstall) {
    $u = Get-ChildItem $InstallDir -Filter "uninstall*.exe" | Select-Object -First 1
    Start-Process $u.FullName -ArgumentList "/S" -Wait
    Start-Sleep -Seconds 3
    Note "after uninstall: install dir exists=$(Test-Path $InstallDir)"
}
$log | Set-Content -Encoding utf8 $Out
