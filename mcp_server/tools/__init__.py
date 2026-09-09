"""`ggip_*` 工具的实现模块。

每个模块导出 `register(mcp, ctx) -> None`，由 `server.py` 显式逐个注册——
刻意不做「自动扫描目录注册」：工具集的规模是本设计的核心约束（见
docs/mcp-agent-integration-design.md 判断 1），新增一个工具必须是一处
显式改动，让人看得见工具数在涨，而不是加个文件就悄悄多一个。
"""
