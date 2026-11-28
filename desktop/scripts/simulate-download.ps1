# 模拟「从网上下载的安装包」：复制一份到「下载」文件夹，加上浏览器下载时会写的网络来源标记
# （Mark of the Web，Zone.Identifier 数据流，ZoneId=3 = Internet），然后像双击一样打开它，
# 看用户会遇到的 SmartScreen / 智能应用控制提示。原安装包不动。
#
# 用法（仓库根目录）：
#   powershell -ExecutionPolicy Bypass -File desktop/scripts/simulate-download.ps1            复制、加标记并打开
#   powershell -ExecutionPolicy Bypass -File desktop/scripts/simulate-download.ps1 -NoLaunch  只复制和加标记，自己去资源管理器里双击
#   powershell -ExecutionPolicy Bypass -File desktop/scripts/simulate-download.ps1 -Cleanup   删掉复制品
param([switch]$NoLaunch, [switch]$Cleanup)
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$Downloads = Join-Path $env:USERPROFILE "Downloads"
$Copy = Join-Path $Downloads "GGIP-download-test-setup.exe"

if ($Cleanup) {
    if (Test-Path $Copy) { Remove-Item $Copy -Force; "已删除 $Copy" } else { "没有复制品" }
    return
}

$Setup = Get-ChildItem (Join-Path $Root "desktop\src-tauri\target\release\bundle\nsis\*-setup.exe") | Select-Object -First 1
if (-not $Setup) { throw "没找到安装包，先运行 desktop/scripts/build.ps1" }

# 复制到仓库外：仓库目录上有其他沙箱设置的 ACL，在仓库里运行 NSIS 安装器会报 "NSIS Error"
Copy-Item $Setup.FullName $Copy -Force

# 浏览器下载时写入的内容（Chrome / Edge 格式）
$zone = "[ZoneTransfer]`r`nZoneId=3`r`nReferrerUrl=https://github.com/`r`nHostUrl=https://github.com/`r`n"
Set-Content -Path $Copy -Stream Zone.Identifier -Value $zone -Encoding Ascii

"复制品：$Copy（$([math]::Round($Setup.Length/1MB)) MB）"
"网络来源标记："
Get-Content -Path $Copy -Stream Zone.Identifier | ForEach-Object { "  $_" }

if (-not $NoLaunch) {
    "正在打开（与在资源管理器里双击相同的启动方式）……"
    # Invoke-Item 走 ShellExecute，与双击一样会触发 SmartScreen 检查
    Invoke-Item $Copy
}
"测完后运行：powershell -ExecutionPolicy Bypass -File desktop/scripts/simulate-download.ps1 -Cleanup"
