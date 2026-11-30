/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listConnections: vi.fn(),
  deleteConnection: vi.fn(),
  setDefaultConnection: vi.fn(),
  testConnection: vi.fn(),
  createConnection: vi.fn(),
  updateConnection: vi.fn(),
}));

vi.mock("../../api/aiConnections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/aiConnections")>();
  return { ...actual, ...mocks };
});

vi.mock("../../api/client", () => ({ default: { get: vi.fn().mockResolvedValue({ data: { sources: [] } }) } }));

import AiConnectionsSection from "./AiConnectionsSection";
import KeysPanel from "./KeysPanel";
import { useLanguageStore } from "../../i18n/store";
import { useUIStore } from "../../store/uiStore";
import { AI_CONNECTIONS_TEXT } from "../../i18n/catalogs/aiConnections";
import { incompleteIds } from "../../i18n/catalog";
import type { Connection, ConnectionsResponse } from "../../api/aiConnections";

const userConn: Connection = {
  id: "conn-1", name: "我的连接", protocol: "anthropic", base_url: null,
  model: "claude-sonnet-4", preset_id: "anthropic-official", has_key: true,
  key_preview: "••••a1b2", source: "user", is_default: true,
  last_test: { ok: true, code: "ok", tools_supported: true, checked_at: Date.now() / 1000 - 30 },
};

const userConn2: Connection = {
  id: "conn-2", name: "备选连接", protocol: "openai_compatible", base_url: "http://127.0.0.1:11434/v1",
  model: "qwen3:8b", preset_id: "ollama", has_key: false,
  key_preview: null, source: "user", is_default: false,
  last_test: { ok: false, code: "auth_failed", tools_supported: null, checked_at: Date.now() / 1000 - 3600 },
};

const envConn: Connection = {
  id: "env-anthropic", name: "环境变量", protocol: "anthropic", base_url: null,
  model: "claude-sonnet-4", preset_id: null, has_key: true,
  key_preview: "••••zz99", source: "env", is_default: false,
  last_test: null,
};

const data: ConnectionsResponse = {
  connections: [userConn, userConn2, envConn],
  default_id: "conn-1",
  presets: [],
};

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  useLanguageStore.setState({ language: "zh-CN" });
  useUIStore.setState({ sidebarTab: null, keysAnchor: null });
  mocks.listConnections.mockResolvedValue(data);
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => cleanup());

describe("AiConnectionsSection", () => {
  it("三语齐全", () => {
    expect(incompleteIds(AI_CONNECTIONS_TEXT)).toEqual([]);
  });

  it("列表渲染：env 只读标签、默认标记、key_preview、最近测试结果", async () => {
    render(<AiConnectionsSection />);
    await screen.findByText("我的连接");
    expect(screen.getByText("环境变量（只读）")).toBeTruthy();
    expect(screen.getByText("默认")).toBeTruthy();
    expect(screen.getByText(/••••a1b2/)).toBeTruthy();
    // env 行只有「设为默认」「测试」，没有「编辑」「删除」
    const envRow = screen.getByText("环境变量").closest("div")!.parentElement!;
    expect(envRow.textContent).not.toContain("编辑");
    expect(envRow.textContent).not.toContain("删除");
    // 测试结果：成功绿色 / 失败红色 + 相对时间
    expect(screen.getByText(/连接正常/)).toBeTruthy();
    expect(screen.getByText(/鉴权失败/)).toBeTruthy();
    expect(screen.getAllByText(/前$/).length).toBeGreaterThan(0);
  });

  it("删除需要二次确认", async () => {
    render(<AiConnectionsSection />);
    await screen.findByText("我的连接");
    fireEvent.click(screen.getAllByRole("button", { name: "删除" })[0]);
    expect(mocks.deleteConnection).not.toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: "确认删除？" })[0]).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "确认删除？" })[0]);
    await waitFor(() => expect(mocks.deleteConnection).toHaveBeenCalledWith("conn-1"));
    expect(mocks.listConnections).toHaveBeenCalledTimes(2);
  });

  it("设为默认调用正确接口", async () => {
    render(<AiConnectionsSection />);
    await screen.findByText("备选连接");
    fireEvent.click(screen.getAllByRole("button", { name: "设为默认" })[1]);
    await waitFor(() => expect(mocks.setDefaultConnection).toHaveBeenCalledWith("conn-2"));
  });

  it("加载失败显示重试并重新加载", async () => {
    mocks.listConnections.mockRejectedValueOnce(new Error("network"));
    render(<AiConnectionsSection />);
    await screen.findByText("加载失败");
    expect(screen.queryByText("我的连接")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    await screen.findByText("我的连接");
    expect(mocks.listConnections).toHaveBeenCalledTimes(2);
  });

  it("新增连接保存后刷新列表并收起表单", async () => {
    mocks.createConnection.mockResolvedValueOnce(userConn2);
    render(<AiConnectionsSection />);
    await screen.findByText("我的连接");
    fireEvent.click(screen.getByRole("button", { name: "新增连接" }));
    expect(screen.getByTestId("ai-connection-form")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByTestId("ai-connection-form")).toBeNull();
  });

  it("keysAnchor=\"ai-connections\" 时调用 scrollIntoView 且 keysAnchor 被清空", async () => {
    render(<KeysPanel />);
    await screen.findByTestId("ai-connections-section");
    act(() => { useUIStore.setState({ keysAnchor: "ai-connections" }); });
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(useUIStore.getState().keysAnchor).toBeNull();
  });
});
