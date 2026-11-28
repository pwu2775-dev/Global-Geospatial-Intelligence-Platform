@echo off
rem GGIP 源码版一键启动：双击运行。首次会安装前后端依赖（需要 Python 3.11+ 与 Node.js 20+）。
rem 实际逻辑在 start.ps1；这里只是绕过「双击 .ps1 会用记事本打开」和执行策略限制。
chcp 65001 >nul
cd /d "%~dp0"
if not exist "frontend\node_modules" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" -Install
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"
)
if errorlevel 1 pause
