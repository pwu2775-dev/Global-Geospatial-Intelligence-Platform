import { describe, expect, it } from "vitest";
import { buildClaudeConfig, formatCallLog, logsUnavailableMessage, formatTokenTime } from "./agentPanelUtils";

describe("智能体面板纯逻辑", () => {
  it("仅在持有刚签发的明文时把令牌写进 Claude 配置", () => {
    const withToken = JSON.parse(buildClaudeConfig("ggip_mcp_once", "M:/GGIP"));
    const withoutToken = JSON.parse(buildClaudeConfig(null, "M:/GGIP"));

    expect(withToken.mcpServers.ggip).toEqual({
      command: "python",
      args: ["-m", "mcp_server.server"],
      cwd: "M:/GGIP",
      env: { GGIP_MCP_TOKEN: "ggip_mcp_once" },
    });
    expect(withoutToken.mcpServers.ggip.env.GGIP_MCP_TOKEN).toBe("<令牌>");
  });

  it("把调用日志的时间、耗时和 bbox 归纳为紧凑字段", () => {
    expect(formatCallLog({
      timestamp: "2026-09-10T04:05:06Z",
      token_name: "研判席",
      tool_name: "ggip_get_features",
      bbox: [120, 30, 121.234, 31.4],
      duration_ms: 1234,
      count: 7,
      truncated: false,
      error: false,
    })).toMatchObject({
      time: "2026-09-10 04:05:06 UTC",
      duration: "1.23 秒",
      bbox: "120.00, 30.00 → 121.23, 31.40",
    });
  });

  it("在日志不可用时优先展示后端给出的原因", () => {
    expect(logsUnavailableMessage(false, "日志不可用：Redis 未连接")).toBe("日志不可用：Redis 未连接");
    expect(logsUnavailableMessage(false)).toBe("日志不可用：审计服务未返回可用原因");
    expect(logsUnavailableMessage(true, "日志不可用：Redis 未连接")).toBeNull();
  });
});

describe("formatTokenTime", () => {
  it("把后端的 Unix 秒当秒解析，而不是当毫秒", () => {
    // 1789000000 秒 ≈ 2026-09；若误当毫秒会变成 1970 年 1 月——浏览器实测踩过。
    const formatted = formatTokenTime(1789000000);
    expect(formatted).toContain("2026");
    expect(formatted).not.toContain("1970");
  });

  it("兼容 ISO 字符串，避免后端改成字符串时静默错一次", () => {
    expect(formatTokenTime("2026-09-10T03:12:44Z")).toContain("2026");
  });

  it("空值用调用方指定的占位文案", () => {
    expect(formatTokenTime(null)).toBe("从未使用");
    expect(formatTokenTime(undefined, "时间未知")).toBe("时间未知");
  });

  it("无法解析时明说时间未知，而不是显示一个假时间", () => {
    expect(formatTokenTime("不是时间")).toBe("时间未知");
  });
});
