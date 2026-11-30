"""桌面版打包清单（desktop/backend.spec）必须带上后端运行时读取的只读数据文件。

news_sources.json 曾漏带：安装版新闻面板与警铃全空，后端也不报错。
"""

from pathlib import Path

from app.services import news

SPEC = Path(__file__).resolve().parents[2] / "desktop" / "backend.spec"


def test_news_catalog_is_bundled():
    spec = SPEC.read_text(encoding="utf-8")
    assert news.CATALOG_PATH.name in spec
    assert news.CATALOG_PATH.exists()


def test_missing_catalog_is_logged(monkeypatch, tmp_path, caplog):
    monkeypatch.setattr(news, "CATALOG_PATH", tmp_path / "missing.json")
    with caplog.at_level("WARNING"):
        assert news._catalog_reader()["sources"] == []
    assert "新闻信源目录读取失败" in caplog.text


def test_mcp_server_is_bundled_for_in_app_agent():
    """应用内对话在后端进程里导入 mcp_server；打包清单必须带上它和工具校验用的元模式文件。"""
    spec = SPEC.read_text(encoding="utf-8")
    assert 'collect_submodules("mcp_server"' in spec
    assert "str(ROOT)" in spec.split("pathex=")[1].split("]")[0]
    assert 'collect_data_files("jsonschema_specifications")' in spec


def test_backend_requirements_cover_agent_chat():
    req = (Path(__file__).resolve().parents[1] / "requirements.txt").read_text(encoding="utf-8")
    for name in ("anthropic", "mcp", "jsonschema"):
        assert any(line.strip().startswith(name) for line in req.splitlines()), name


def test_ai_presets_bundled_and_tracked():
    """模型预设在 app/data 下（该目录默认被 .gitignore 忽略），打包与仓库都必须带上。"""
    import subprocess

    from app.services import ai_connections

    spec = SPEC.read_text(encoding="utf-8")
    assert ai_connections.PRESETS_PATH.name in spec and ai_connections.PRESETS_PATH.exists()
    root = SPEC.parents[1]
    if not (root / ".git").exists():
        return  # 源码包等非 git 环境只校验打包清单
    ignored = subprocess.run(["git", "ls-files", "--error-unmatch", "backend/app/data/ai_presets.json"],
                             cwd=root, capture_output=True)
    assert ignored.returncode == 0, "ai_presets.json 未被 git 跟踪（需 git add -f）"
