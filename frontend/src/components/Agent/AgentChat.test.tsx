/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Connection } from "../../api/aiConnections";
import { useLanguageStore } from "../../i18n/store";
import { useUIStore } from "../../store/uiStore";
import AgentChat from "./AgentChat";
import { AGENT_CHAT_TEXT } from "../../i18n/catalogs/agentChat";
import { incompleteIds } from "../../i18n/catalog";
import type { ChatEvent, ChatSettings, SessionMeta } from "./agentChatApi";

const {
  listConnections, getSettings, putSettings, listSessions, createSession,
  getSession, deleteSession, stopSession, sendMessage,
} = vi.hoisted(() => ({
  listConnections: vi.fn(),
  getSettings: vi.fn(),
  putSettings: vi.fn(),
  listSessions: vi.fn(),
  createSession: vi.fn(),
  getSession: vi.fn(),
  deleteSession: vi.fn(),
  stopSession: vi.fn(),
  sendMessage: vi.fn(),
}));

vi.mock("../../api/aiConnections", () => ({ listConnections }));
vi.mock("./agentChatApi", () => ({
  getSettings, putSettings, listSessions, createSession, getSession, deleteSession, stopSession, sendMessage,
  parseSse: vi.fn(),
}));
vi.mock("./AiConnectionForm", () => ({ default: () => null }));

const connection: Connection = {
  id: "c1", name: "Claude", protocol: "anthropic", base_url: null, model: "claude-sonnet",
  preset_id: null, has_key: true, key_preview: "••••a1b2", source: "user", is_default: true, last_test: null,
};
const settings: ChatSettings = {
  connection_id: "c1", model: "claude-sonnet", effort: "medium", groups: ["discovery"],
  available_groups: [{ id: "discovery", name_zh: "发现", description: "查看平台能力目录" }],
  default_groups: ["discovery"],
};
const session: SessionMeta = {
  id: "s1", title: "Chat", connection_id: "c1", connection_name: "Claude", model: "claude-sonnet",
  protocol: "anthropic", created_at: 1_800_000_000, updated_at: 1_800_000_000, message_count: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  useLanguageStore.setState({ language: "zh-CN", manual: false });
  useUIStore.setState({ sidebarTab: null, keysAnchor: null });
  listConnections.mockResolvedValue({ connections: [connection], default_id: "c1", presets: [] });
  getSettings.mockResolvedValue(settings);
  listSessions.mockResolvedValue([]);
  createSession.mockResolvedValue(session);
  getSession.mockResolvedValue({ ...session, messages: [] });
  deleteSession.mockResolvedValue(undefined);
  stopSession.mockResolvedValue(undefined);
  putSettings.mockImplementation(async (patch: Partial<ChatSettings>) => ({ ...settings, ...patch }));
  sendMessage.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  useLanguageStore.setState({ language: "zh-CN", manual: false });
});

async function ready(): Promise<void> {
  await waitFor(() => expect(screen.getByRole("combobox", { name: /连接|Connection/ })).toBeTruthy());
}

describe("空连接引导", () => {
  it("无连接显示引导卡片，不显示输入框", async () => {
    listConnections.mockResolvedValue({ connections: [], default_id: null, presets: [] });
    getSettings.mockRejectedValue(new Error("none"));
    render(<AgentChat />);
    expect(await screen.findByText("先添加一个模型连接")).toBeTruthy();
    expect(screen.getByRole("button", { name: "快速添加" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "在密钥面板管理" })).toBeTruthy();
    expect(screen.queryByLabelText("输入问题，Enter 发送，Shift+Enter 换行")).toBeNull();
    expect(createSession).not.toHaveBeenCalled();
  });

  it("「在密钥面板管理」设置 sidebarTab 与 keysAnchor", async () => {
    listConnections.mockResolvedValue({ connections: [], default_id: null, presets: [] });
    render(<AgentChat />);
    fireEvent.click(await screen.findByRole("button", { name: "在密钥面板管理" }));
    expect(useUIStore.getState().sidebarTab).toBe("keys");
    expect(useUIStore.getState().keysAnchor).toBe("ai-connections");
  });
});

describe("发送与事件流", () => {
  it("按事件渲染文本、工具卡片 running → ok、notice 与 done", async () => {
    let finish: (() => void) | undefined;
    sendMessage.mockImplementation(async (_id: string, _text: string, _lang: string, onEvent: (e: ChatEvent) => void) => {
      onEvent({ type: "text", delta: "分析" });
      onEvent({ type: "tool_start", id: "t1", name: "fetch", input_summary: "layer: roads" });
      await new Promise<void>((resolve) => {
        finish = () => {
          onEvent({ type: "tool_end", id: "t1", status: "ok", duration_ms: 12 });
          onEvent({ type: "notice", code: "max_tokens" });
          onEvent({ type: "done", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0 } });
          resolve();
        };
      });
    });
    render(<AgentChat />);
    await ready();
    const input = screen.getByLabelText("输入问题，Enter 发送，Shift+Enter 换行");
    fireEvent.change(input, { target: { value: "请分析" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    expect(await screen.findByText("请分析")).toBeTruthy();
    expect(await screen.findByText("分析")).toBeTruthy();
    expect(await screen.findByText("运行中")).toBeTruthy();
    expect(screen.getByText(/fetch/)).toBeTruthy();
    act(() => finish?.());
    expect(await screen.findByText("成功")).toBeTruthy();
    expect(screen.getByText("回复被截断")).toBeTruthy();
    expect(sendMessage).toHaveBeenCalledWith("s1", "请分析", "zh-CN", expect.any(Function), expect.any(Object));
  });

  it("auth_failed 显示文案与密钥面板按钮", async () => {
    sendMessage.mockImplementation(async (_id: string, _text: string, _lang: string, onEvent: (e: ChatEvent) => void) => {
      onEvent({ type: "error", code: "auth_failed", retryable: false });
    });
    render(<AgentChat />);
    await ready();
    const input = screen.getByLabelText("输入问题，Enter 发送，Shift+Enter 换行");
    fireEvent.change(input, { target: { value: "问题" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    expect(await screen.findByText("连接认证失败，请在密钥面板检查密钥")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "在密钥面板管理" }));
    expect(useUIStore.getState().keysAnchor).toBe("ai-connections");
  });

  it("停止按钮 abort fetch 并调用 stopSession", async () => {
    let release: (() => void) | undefined;
    sendMessage.mockImplementation(async () => new Promise<void>((resolve) => {
      release = () => resolve();
    }));
    render(<AgentChat />);
    await ready();
    const input = screen.getByLabelText("输入问题，Enter 发送，Shift+Enter 换行");
    fireEvent.change(input, { target: { value: "问题" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    const stopButton = await screen.findByRole("button", { name: "停止" });
    const signal = sendMessage.mock.calls[0][4] as AbortSignal;
    fireEvent.click(stopButton);
    expect(signal.aborted).toBe(true);
    expect(stopSession).toHaveBeenCalledWith("s1");
    release?.();
  });

  it("Enter 发送，Shift+Enter 不发送，空文本不发送", async () => {
    render(<AgentChat />);
    await ready();
    const input = screen.getByLabelText("输入问题，Enter 发送，Shift+Enter 换行");
    fireEvent.change(input, { target: { value: "问题" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(input).toHaveProperty("value", "问题");
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });
});

describe("文案", () => {
  it("三语齐全", () => {
    expect(incompleteIds(AGENT_CHAT_TEXT)).toEqual([]);
  });

  it("英文界面不出现汉字", async () => {
    useLanguageStore.setState({ language: "en" });
    const { container } = render(<AgentChat />);
    await ready();
    expect(container.textContent ?? "").not.toMatch(/[\u4e00-\u9fff]/);
  });
});

describe("「问 AI」预填", () => {
  it("agentPrompt 预填进输入框后清空，不自动发送", async () => {
    render(<AgentChat />);
    await ready();
    act(() => { useUIStore.setState({ agentPrompt: "请分析这条新闻：标题 X" }); });
    await waitFor(() => expect((screen.getByRole("textbox", { name: /输入|消息|问题/ }) as HTMLTextAreaElement).value).toBe("请分析这条新闻：标题 X"));
    expect(useUIStore.getState().agentPrompt).toBeNull();
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
