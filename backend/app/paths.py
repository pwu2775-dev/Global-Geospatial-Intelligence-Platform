"""可写数据目录的统一入口。

源码运行时沿用原来的位置（backend/data、backend/.cache、仓库根 .env），行为不变。
桌面版（Tauri 外壳）启动后端时设置 GGIP_DATA_DIR（默认 %APPDATA%/GGIP），
安装目录只读，所有写入——缓存、下载的本地数据、用户密钥、监控归档——都落到这里。

随包只读的数据（app/data/space、solar_elements.json 等）仍按模块 __file__ 定位，不经过这里。
"""

from __future__ import annotations

import os
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent

_user_dir = os.environ.get("GGIP_DATA_DIR", "").strip()

if _user_dir:
    USER_DIR: Path | None = Path(_user_dir).expanduser().resolve()
    DATA_DIR = USER_DIR / "data"
    CACHE_DIR = USER_DIR / "cache"
    ENV_FILE = USER_DIR / ".env"
    # routes_net 的航线 GeoJSON 缓存源码模式下写在 app/data 里；桌面版 app/ 只读。
    APP_CACHE_DIR = DATA_DIR
else:
    USER_DIR = None
    DATA_DIR = BACKEND_DIR / "data"
    CACHE_DIR = BACKEND_DIR / ".cache"
    ENV_FILE = BACKEND_DIR.parent / ".env"
    APP_CACHE_DIR = APP_DIR / "data"

if USER_DIR is not None:
    for _d in (DATA_DIR, CACHE_DIR):
        _d.mkdir(parents=True, exist_ok=True)
