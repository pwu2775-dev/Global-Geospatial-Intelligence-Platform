/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { post } }));

import NewsAiBrief from "./NewsAiBrief";
import { useUIStore } from "../../store/uiStore";
import { useLanguageStore } from "../../i18n/store";
import { NEWS_AI_TEXT } from "../../i18n/catalogs/newsAi";
import { incompleteIds } from "../../i18n/catalog";

const NOW = Math.floor(Date.now() / 1000);
const han = /[\u3400-\u9fff\uf900-\ufaff]/u;

const brief = (over: Record<string, unknown> = {}) => ({
  kind: "world", country: null, text: "Point one [1]", lang: "zh-CN",
  sources: [{ n: 1, title: "Src One", url: "https://a.example/1", source_name: "Wire", time: "2026-11-30", outlets: 2 }],
  connection_name: "MyConn", model: "m-1", generated_at: NOW, cached: false, note_id: null,
  ...over,
});

beforeEach(() => {
  post.mockReset();
  post.mockResolvedValue({ data: brief() });
  useUIStore.setState({ sidebarTab: null, keysAnchor: null, agentPrompt: null });
  useLanguageStore.setState({ language: "zh-CN" });
  localStorage.clear();
});
afterEach(() => cleanup());

async function flush() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

describe("AI 简报卡片", () => {
  it("未生成时不发请求，显示说明与生成按钮", () => {
    render(<NewsAiBrief country={null} />);
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText(/默认模型连接/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "生成" })).toBeTruthy();
  });

  it("世界简报：点击生成请求 /world 并带 lang", async () => {
    render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    expect(post).toHaveBeenCalledWith("/agent/briefs/world", { lang: "zh-CN" }, { timeout: 120000 });
  });

  it("国家简报：请求 /country 并带 country", async () => {
    render(<NewsAiBrief country="CN" />);
    expect(screen.getByText(/AI 国家简报 · CN/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    expect(post).toHaveBeenCalledWith("/agent/briefs/country", { lang: "zh-CN", country: "CN" }, { timeout: 120000 });
  });

  it("[1] 渲染成带正确 href 的上标链接，不存在的编号原样显示", async () => {
    post.mockResolvedValue({ data: brief({ text: "Alpha [1] and [9]" }) });
    const { container } = render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    const link = screen.getByRole("link", { name: "[1]" });
    expect(link.getAttribute("href")).toBe("https://a.example/1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.queryByRole("link", { name: "[9]" })).toBeNull();
    expect(container.textContent).toContain("[9]");
  });

  it("<script> 文本按纯文本显示，不注入 HTML", async () => {
    post.mockResolvedValue({ data: brief({ text: "<script>alert(1)</script>" }) });
    const { container } = render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });

  it("briefNoNews 显示没有可用新闻", async () => {
    post.mockResolvedValue({ data: brief({ text: "", note_id: "briefNoNews" }) });
    render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    expect(screen.getByText("当前时间窗内没有可用的新闻。")).toBeTruthy();
  });

  it("no_connection 提示去配置，点击设置 sidebarTab 与 keysAnchor", async () => {
    post.mockRejectedValueOnce({ response: { status: 400, data: { error: "no_connection", retryable: false } } });
    render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    expect(screen.getByText("还没有配置模型连接。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "去配置" }));
    expect(useUIStore.getState().sidebarTab).toBe("keys");
    expect(useUIStore.getState().keysAnchor).toBe("ai-connections");
  });

  it("重新生成带 refresh:true", async () => {
    const { container } = render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    post.mockResolvedValueOnce({ data: brief({ cached: true }) });
    fireEvent.click(screen.getByRole("button", { name: "重新生成" }));
    await flush();
    expect(post.mock.calls[post.mock.calls.length - 1]).toEqual([
      "/agent/briefs/world", { lang: "zh-CN", refresh: true }, { timeout: 120000 },
    ]);
    expect(container.textContent).toContain("缓存");
  });

  it("country 变化时清空上一次结果", async () => {
    post.mockResolvedValue({ data: brief({ text: "CN only text" }) });
    const { container, rerender } = render(<NewsAiBrief country="CN" />);
    fireEvent.click(screen.getByRole("button", { name: "生成" }));
    await flush();
    expect(container.textContent).toContain("CN only text");
    rerender(<NewsAiBrief country="US" />);
    await flush();
    expect(container.textContent).not.toContain("CN only text");
    expect(screen.getByText(/AI 国家简报 · US/)).toBeTruthy();
  });

  it("英文界面不出现汉字", async () => {
    useLanguageStore.setState({ language: "en" });
    post.mockResolvedValue({ data: brief({ text: "English summary [1]", lang: "en" }) });
    const { container } = render(<NewsAiBrief country={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await flush();
    expect(han.test(container.textContent ?? "")).toBe(false);
  });
});

describe("AI 简报 i18n 目录", () => {
  it("NEWS_AI_TEXT 三语齐全", () => {
    expect(incompleteIds(NEWS_AI_TEXT)).toEqual([]);
  });
});
