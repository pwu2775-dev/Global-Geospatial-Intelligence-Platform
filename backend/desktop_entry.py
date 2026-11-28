"""桌面版后端入口（PyInstaller 冻结后即 ggip-backend.exe）。

由 Tauri 外壳以子进程启动：
    ggip-backend.exe --port 51234 --data-dir "%APPDATA%/GGIP" --frontend-dist "<安装目录>/frontend"

参数会写成环境变量 GGIP_DATA_DIR / GGIP_FRONTEND_DIST，必须在导入 app 之前设置
（app.paths 与 app.config 在导入时读取它们）。只监听 127.0.0.1。
"""

from __future__ import annotations

import argparse
import multiprocessing
import os
import sys


def _exit_with_parent(pid: int) -> None:
    """外壳进程意外退出（崩溃、被任务管理器结束）时后端跟着退出，不留后台进程。"""
    if sys.platform != "win32":
        return
    import ctypes
    import threading

    SYNCHRONIZE = 0x00100000
    kernel32 = ctypes.windll.kernel32
    handle = kernel32.OpenProcess(SYNCHRONIZE, False, pid)
    if not handle:
        os._exit(0)  # 父进程已经不在了

    def wait() -> None:
        kernel32.WaitForSingleObject(handle, 0xFFFFFFFF)
        os._exit(0)

    threading.Thread(target=wait, name="parent-watch", daemon=True).start()


def main() -> None:
    parser = argparse.ArgumentParser(prog="ggip-backend")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--data-dir", default=os.environ.get("GGIP_DATA_DIR", ""))
    parser.add_argument("--frontend-dist", default=os.environ.get("GGIP_FRONTEND_DIST", ""))
    parser.add_argument("--parent-pid", type=int, default=0)
    args = parser.parse_args()

    if args.parent_pid:
        _exit_with_parent(args.parent_pid)

    if args.data_dir:
        os.environ["GGIP_DATA_DIR"] = args.data_dir
    if args.frontend_dist:
        os.environ["GGIP_FRONTEND_DIST"] = args.frontend_dist
    # 桌面版页面与接口同源，CORS 只需放行自身。
    os.environ.setdefault("CORS_ORIGINS", f"http://127.0.0.1:{args.port},http://localhost:{args.port}")
    os.environ.setdefault("ENVIRONMENT", "desktop")
    os.environ.setdefault("DEBUG", "false")

    import uvicorn

    from app.main import app

    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="info", access_log=False)


if __name__ == "__main__":
    multiprocessing.freeze_support()
    sys.exit(main())
