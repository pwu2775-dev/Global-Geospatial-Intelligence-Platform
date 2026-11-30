/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useLanguageStore } from "../../i18n";
import AgentPanel from "./AgentPanel";

vi.mock("../../api/client", () => ({
  default: {
    get: vi.fn(async (path: string) => ({
      data: path.endsWith("/tokens")
        ? { tokens: [], tool_groups: [{ id: "discovery", name_zh: "发现", description: "查看平台能力目录与图层说明。" }], default_groups: [] }
        : { calls: [], logs_available: true },
    })),
  },
}));
vi.mock("./AgentChat", () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  useLanguageStore.setState({ language: "zh-CN", manual: false });
  vi.unstubAllGlobals();
});

it("updates configuration, permission group labels and audit headings without remounting", async () => {
  vi.stubGlobal("WebSocket", class { close() {} });
  useLanguageStore.getState().setLanguage("zh-CN");
  render(<AgentPanel />);
  fireEvent.click(screen.getByRole("tab", { name: "外部接入" }));
  await screen.findByText("发现");
  expect(screen.getByLabelText("Claude MCP 配置")).toHaveProperty("value", expect.stringContaining("<仓库路径>"));
  act(() => useLanguageStore.getState().setLanguage("en"));
  expect(screen.getByText("Discovery")).toBeTruthy();
  expect(screen.getByText("Live call log")).toBeTruthy();
  expect(screen.getByLabelText("Claude MCP configuration")).toHaveProperty("value", expect.stringContaining("<repository path>"));
  act(() => useLanguageStore.getState().setLanguage("ja"));
  expect(screen.getByText("機能の確認")).toBeTruthy();
  expect(screen.getByText("リアルタイム呼び出しログ")).toBeTruthy();
  expect(screen.getByLabelText("Claude MCP の設定")).toHaveProperty("value", expect.stringContaining("<リポジトリのパス>"));
});

it("默认显示对话页签", () => {
  vi.stubGlobal("WebSocket", class { close() {} });
  render(<AgentPanel />);
  expect(screen.getByRole("tab", { name: "对话" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByRole("tab", { name: "外部接入" }).getAttribute("aria-selected")).toBe("false");
});

