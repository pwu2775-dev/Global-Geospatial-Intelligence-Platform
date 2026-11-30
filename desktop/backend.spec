# PyInstaller 配置：把 FastAPI 后端冻结成 onedir 目录 dist/ggip-backend/。
# 运行：python -m PyInstaller desktop/backend.spec --noconfirm --distpath desktop/build/pyi-dist --workpath desktop/build/pyi-work
# 产物由 desktop/scripts/build.ps1 复制到 Tauri 资源目录。
# ruff: noqa
import os
from pathlib import Path

import sys

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH).resolve().parent
BACKEND = ROOT / "backend"
# mcp_server 在仓库根：「智能体」面板的外部接入令牌与应用内对话的工具桥接都要导入它
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# 随包只读数据（缓存目录 app/.cache 与 app/data 根下的运行时缓存不带）
datas = []
for rel in ("app/data/space",):
    src = BACKEND / rel
    for f in src.rglob("*"):
        if f.is_file():
            datas.append((str(f), str(Path(rel) / f.relative_to(src).parent)))
# app/data 根下的只读目录文件（逐个列出：同目录还有 airline_routes.geojson 等运行时缓存，不带）
for name in ("news_sources.json", "ai_presets.json"):
    datas.append((str(BACKEND / "app/data" / name), "app/data"))
for f in (BACKEND / "app/services").glob("*.json"):
    datas.append((str(f), "app/services"))
# 工具参数校验（jsonschema）运行时要读元模式文件
datas += collect_data_files("jsonschema_specifications")

hiddenimports = (
    # Celery 任务与离线脚本桌面版不用
    collect_submodules("app", filter=lambda m: not m.startswith(("app.tasks", "app.core.celery_app", "app.scripts")))
    + collect_submodules("uvicorn")
    # 应用内对话：进程内建 FastMCP 实例调用 mcp_server 的工具（测试与命令行入口不带）
    + collect_submodules("mcp_server", filter=lambda m: not m.startswith("mcp_server.tests"))
    + collect_submodules("mcp.server.fastmcp")
    + ["skyfield", "shapely", "scipy.special", "websockets.legacy", "httptools", "watchfiles"]
)

a = Analysis(
    [str(BACKEND / "desktop_entry.py")],
    pathex=[str(BACKEND), str(ROOT)],
    datas=datas,
    hiddenimports=hiddenimports,
    excludes=[
        "tkinter", "matplotlib", "IPython", "jupyter", "notebook", "pytest",
        "torch", "tensorflow", "pandas.tests", "PyQt5", "PyQt6", "PySide6",
        "celery", "alembic",
    ],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, [],
    exclude_binaries=True,
    name="ggip-backend",
    console=True,  # 外壳以 CREATE_NO_WINDOW 启动，不会弹黑框；保留控制台便于单独排错
    upx=False,
)
coll = COLLECT(exe, a.binaries, a.datas, name="ggip-backend", upx=False)
