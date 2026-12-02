"""应用版本的唯一来源。

后端、Tauri 外壳（tauri.conf.json / Cargo.toml）与前端 package.json 必须保持一致，
tests/test_app_update.py 里有断言防止漂移；升版本时四处一起改。
"""

APP_VERSION = "0.1.0"
