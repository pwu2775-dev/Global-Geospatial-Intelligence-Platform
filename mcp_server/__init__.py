"""GGIP MCP 服务器：把平台的时空数据能力暴露成 MCP 工具供 AI Agent 调用。

刻意做成**独立进程**而不是挂进 FastAPI 应用（见 docs/mcp-agent-integration-design.md
判断 3）：Agent 的慢工具不该占用地图的事件循环，MCP 崩了也不该连地图都打不开。

后端 REST API 本身没有鉴权（靠只监听 localhost 防护），所以令牌闸门、配额闸门、
工具授权全部落在本进程里——这是本包存在的第二个理由。
"""
