# PyInstaller 配置：把 FastAPI 后端冻结成 onedir 目录 dist/ggip-backend/。
# 运行：python -m PyInstaller desktop/backend.spec --noconfirm --distpath desktop/build/pyi-dist --workpath desktop/build/pyi-work
# 产物由 desktop/scripts/build.ps1 复制到 Tauri 资源目录。
# ruff: noqa
import os
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

ROOT = Path(SPECPATH).resolve().parent
BACKEND = ROOT / "backend"

# 随包只读数据（缓存目录 app/.cache 与 app/data 根下的运行时缓存不带）
datas = []
for rel in ("app/data/space",):
    src = BACKEND / rel
    for f in src.rglob("*"):
        if f.is_file():
            datas.append((str(f), str(Path(rel) / f.relative_to(src).parent)))
for f in (BACKEND / "app/services").glob("*.json"):
    datas.append((str(f), "app/services"))

hiddenimports = (
    # Celery 任务与离线脚本桌面版不用
    collect_submodules("app", filter=lambda m: not m.startswith(("app.tasks", "app.core.celery_app", "app.scripts")))
    + collect_submodules("uvicorn")
    + ["skyfield", "shapely", "scipy.special", "websockets.legacy", "httptools", "watchfiles"]
)

a = Analysis(
    [str(BACKEND / "desktop_entry.py")],
    pathex=[str(BACKEND)],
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
