"""后端代码里 import 的第三方包必须在 requirements.txt 声明。

开发机全局环境往往多装了包，漏声明只有在干净环境（桌面版冻结、新克隆）才暴露：
cryptography、lxml 都因此让整个后端起不来。
"""

import ast
import re
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
# import 名 → PyPI 包名
ALIASES = {"PIL": "pillow", "dotenv": "python-dotenv", "jwt": "pyjwt", "yaml": "pyyaml"}
# 本仓库内部包
INTERNAL = {"app", "mcp_server", "tests"}
# FastAPI 的硬依赖，装了 fastapi 必有
VIA_FASTAPI = {"starlette", "anyio"}


def _declared() -> set[str]:
    names = set()
    for line in (BACKEND / "requirements.txt").read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if line:
            names.add(re.split(r"[<>=!~\[; ]", line, 1)[0].strip().lower().replace("_", "-"))
    return names


def _imports() -> dict[str, str]:
    found: dict[str, str] = {}
    for f in (BACKEND / "app").rglob("*.py"):
        for node in ast.walk(ast.parse(f.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Import):
                mods = [a.name for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                mods = [node.module]
            else:
                continue
            for m in mods:
                found.setdefault(m.split(".")[0], str(f.relative_to(BACKEND)))
    return found


def test_third_party_imports_are_declared():
    declared = _declared()
    missing = []
    for mod, where in sorted(_imports().items()):
        if mod in sys.stdlib_module_names or mod in INTERNAL or mod in VIA_FASTAPI or mod == "__future__":
            continue
        pkg = ALIASES.get(mod, mod).lower().replace("_", "-")
        if pkg not in declared:
            missing.append(f"{mod}（{where}）")
    assert not missing, "requirements.txt 未声明：" + "、".join(missing)
