# 把 build.ps1 的产物打成 Microsoft Store 用的 MSIX（不签名：商店会重新签名）。
# 前提：已跑过 desktop/scripts/build.ps1（需要 desktop/build/stage/* 与 target/release/ggip-desktop.exe）。
# 用法（仓库根目录）：
#   powershell -ExecutionPolicy Bypass -File desktop/scripts/build-msix.ps1 -Version 0.1.0.0
# 商店标识从环境变量读（Partner Center「产品标识」页，逐字照抄）：
#   MSIX_IDENTITY_NAME  MSIX_PUBLISHER  MSIX_PUBLISHER_DISPLAY_NAME  MSIX_DISPLAY_NAME
# 未设置时用本地测试标识（不能提交商店）。本机试用：开启「开发人员模式」后
#   Add-AppxPackage -Register desktop\build\msix-layout\AppxManifest.xml
# 按目录注册运行（与商店安装同样的包标识和文件虚拟化）。注意先把 msix-layout 复制到仓库外再注册：
# 本仓库目录带其他沙箱的显式 ACL，在仓库内注册时 WebView2 建不起来（0x800700AA，应用一闪即退）；
# 卸载用 Get-AppxPackage GGIP.Desktop.LocalTest | Remove-AppxPackage。
# 未签名的 .msix 无法直接安装（含可执行入口的包必须签名，0x80073D2B）。产物：desktop/build/GGIP_<版本>_x64.msix
param(
    [string]$Version = "0.1.0.0",
    [string]$IdentityName = $env:MSIX_IDENTITY_NAME,
    [string]$Publisher = $env:MSIX_PUBLISHER,
    [string]$PublisherDisplayName = $env:MSIX_PUBLISHER_DISPLAY_NAME,
    [string]$DisplayName = $env:MSIX_DISPLAY_NAME
)
$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$Desktop = Join-Path $Root "desktop"
$Build = Join-Path $Desktop "build"
$Stage = Join-Path $Build "stage"
$Layout = Join-Path $Build "msix-layout"
$Exe = Join-Path $Desktop "src-tauri\target\release\ggip-desktop.exe"

# 商店要求第四段为 0
if ($Version -notmatch '^\d+\.\d+\.\d+\.0$') { throw "版本号须为 a.b.c.0 形式（商店要求第四段为 0），收到：$Version" }

$local = -not $IdentityName
if ($local) {
    $IdentityName = "GGIP.Desktop.LocalTest"
    $Publisher = "CN=GGIP Local Test"
    $PublisherDisplayName = "GGIP"
    Write-Host "未设置 MSIX_IDENTITY_NAME：生成本地测试包（不能提交商店）" -ForegroundColor Yellow
} elseif (-not $Publisher -or -not $PublisherDisplayName) {
    throw "MSIX_PUBLISHER / MSIX_PUBLISHER_DISPLAY_NAME 未设置（从 Partner Center 产品标识页抄）"
}
if (-not $DisplayName) { $DisplayName = "GGIP" }

foreach ($p in $Exe, (Join-Path $Stage "ggip-backend"), (Join-Path $Stage "frontend")) {
    if (-not (Test-Path $p)) { throw "缺少 $p，先运行 desktop/scripts/build.ps1" }
}

# makeappx：Windows SDK 里取最新版本（GitHub windows-latest 镜像自带）
$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
    Sort-Object { [version]($_.Directory.Parent.Name) } -Descending | Select-Object -First 1
if (-not $makeappx) { throw "找不到 makeappx.exe（需要安装 Windows 10/11 SDK）" }

Write-Host "`n== 组装 MSIX 目录 ==" -ForegroundColor Cyan
if (Test-Path $Layout) { Remove-Item -Recurse -Force $Layout }
New-Item -ItemType Directory -Force $Layout | Out-Null
Copy-Item $Exe $Layout
Copy-Item -Recurse (Join-Path $Stage "ggip-backend") (Join-Path $Layout "ggip-backend")
Copy-Item -Recurse (Join-Path $Stage "frontend") (Join-Path $Layout "frontend")
Copy-Item -Recurse (Join-Path $Desktop "msix\Assets") (Join-Path $Layout "Assets")
Copy-Item (Join-Path $Root "LICENSE") $Layout

$esc = { param($s) [Security.SecurityElement]::Escape($s) }
$manifest = Get-Content (Join-Path $Desktop "msix\AppxManifest.template.xml") -Raw -Encoding UTF8
$manifest = $manifest.Replace("{{IDENTITY_NAME}}", (& $esc $IdentityName)).
    Replace("{{PUBLISHER}}", (& $esc $Publisher)).
    Replace("{{PUBLISHER_DISPLAY_NAME}}", (& $esc $PublisherDisplayName)).
    Replace("{{DISPLAY_NAME}}", (& $esc $DisplayName)).
    Replace("{{VERSION}}", $Version)
if ($manifest -match '\{\{') { throw "清单里还有未填的占位符" }
[IO.File]::WriteAllText((Join-Path $Layout "AppxManifest.xml"), $manifest, (New-Object Text.UTF8Encoding $false))

Write-Host "`n== makeappx pack ==" -ForegroundColor Cyan
$suffix = if ($local) { "_localtest" } else { "" }
$Out = Join-Path $Build ("GGIP_{0}_x64{1}.msix" -f $Version, $suffix)
& $makeappx.FullName pack /d $Layout /p $Out /o /h SHA256
if ($LASTEXITCODE) { throw "makeappx 失败" }
"{0}  {1:N0} MB" -f $Out, ((Get-Item $Out).Length / 1MB)
