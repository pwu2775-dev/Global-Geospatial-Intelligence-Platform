<#
.SYNOPSIS
    统计当前目录下的代码文件数、总行数和总字数（字符数）
#>

$CurrentPath = Get-Location
$ExcludeDirs = @("node_modules", ".git", "dist", "build", "bin", "obj", "packages", ".venv", "venv", "target")

$extensions = @(
    "*.ps1","*.psm1","*.psd1",
    "*.cs","*.vb","*.fs",
    "*.js","*.jsx","*.ts","*.tsx","*.mjs",
    "*.py","*.pyi",
    "*.java","*.kt","*.scala","*.groovy",
    "*.cpp","*.cxx","*.cc","*.c","*.h","*.hpp","*.rs","*.go",
    "*.php","*.rb","*.lua",
    "*.html","*.htm","*.css","*.scss","*.less","*.vue","*.svelte",
    "*.sql","*.json","*.yaml","*.yml","*.md","*.xml","*.config"
)

Write-Host "正在统计目录: $CurrentPath" -ForegroundColor Cyan

$files = Get-ChildItem -Path $CurrentPath -Recurse -File -Include $extensions |
    Where-Object {
        $filePath = $_.FullName
        -not ($ExcludeDirs | Where-Object { $filePath -like "*\$_\\*" })
    }

$totalFiles = $files.Count
$totalLines = 0
$totalChars = 0
$topFiles = @()

Write-Host "找到 $totalFiles 个文件，正在统计行数和字数..." -ForegroundColor Yellow

foreach ($file in $files) {
    try {
        $content = Get-Content -LiteralPath $file.FullName -ErrorAction SilentlyContinue -Raw
        if ($null -ne $content) {
            $lineCount = ($content | Measure-Object -Line).Lines
            $charCount = $content.Length   # 总字符数（字数）

            $totalLines += $lineCount
            $totalChars += $charCount

            $topFiles += [PSCustomObject]@{
                File     = $file.FullName.Replace($CurrentPath.Path, ".")
                Lines    = $lineCount
                Chars    = $charCount
            }
        }
    }
    catch {
        Write-Warning "跳过无法读取的文件: $($file.Name)"
    }
}

# 输出结果
Write-Host "`n==================== 统计结果 ====================" -ForegroundColor Green
Write-Host "当前目录       : $CurrentPath" 
Write-Host "代码文件总数   : $totalFiles" 
Write-Host "总代码行数     : $totalLines" 
Write-Host "总代码字数     : $totalChars" -ForegroundColor White
Write-Host "==================================================" -ForegroundColor Green

# 显示行数最多的10个文件
Write-Host "`n行数最多的 10 个文件：" -ForegroundColor Cyan
$topFiles | Sort-Object Lines -Descending | 
    Select-Object -First 10 | 
    Format-Table -AutoSize

# 显示字数最多的10个文件
Write-Host "`n字数最多的 10 个文件：" -ForegroundColor Cyan
$topFiles | Sort-Object Chars -Descending | 
    Select-Object -First 10 | 
    Format-Table -AutoSize