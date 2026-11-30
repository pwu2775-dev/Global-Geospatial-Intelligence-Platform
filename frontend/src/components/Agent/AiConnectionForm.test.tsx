/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createConnection: vi.fn(),
  updateConnection: vi.fn(),
  listModels: vi.fn(),
  testConnection: vi.fn(),
}));

vi.mock("../../api/aiConnections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/aiConnections")>();
  return { ...actual, ...mocks };
});

import AiConnectionForm from "./AiConnectionForm";
import { useLanguageStore } from "../../i18n/store";
import { AI_CONNECTIONS_TEXT } from "../../i18n/catalogs/aiConnections";
import { incompleteIds } from "../../i18n/catalog";
import type { Connection, ModelInfo, Preset } from "../../api/aiConnections";

const presetAnthropic: Preset = {
  id: "anthropic-official", name: "Anthropic Official", protocol: "anthropic", base_url: null,
  requires_key: true, local: false, key_url: null, note_id: null,
  models: [
    { id: "claude-sonnet-4", label: "Claude Sonnet 4", tags: [], tools: true, default: true },
  ],
  supports_model_list: true, verified_source: null, verified_at: null,
};

const presetLocal: Preset = {
  id: "ollama", name: "Ollama Local", protocol: "openai_compatible", base_url: "http://127.0.0.1:11434/v1",
  requires_key: false, local: true, key_url: null, note_id: null,
  models: [
    { id: "qwen3:8b", label: "Qwen3 8B", tags: [], tools: true, default: true },
  ],
  supports_model_list: true, verified_source: null, verified_at: null,
};

const presets = [presetAnthropic, presetLocal];

const savedConn: Connection = {
  id: "abc123", name: "我的连接", protocol: "anthropic", base_url: null,
  model: "claude-sonnet-4", preset_id: "anthropic-official", has_key: true,
  key_preview: "••••a1b2", source: "user", is_default: false,
  last_test: null,
};

const onlineModels: ModelInfo[] = [
  { id: "claude-haiku-4", kind: "chat" },
  { id: "claude-sonnet-4", kind: "chat" },
  { id: "claude-opus-4", kind: "chat" },
  { id: "bge-m3", kind: "other" },
];

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  useLanguageStore.setState({ language: "zh-CN" });
  mocks.listModels.mockResolvedValue({
    models: onlineModels,
    recommended: ["claude-sonnet-4"],
    cached: false,
    error_code: null,
  });
});

afterEach(() => cleanup());

const getByAria = (aria: string) => screen.getByLabelText(aria) as HTMLInputElement;

describe("AiConnectionForm", () => {
  it("三语齐全", () => {
    expect(incompleteIds(AI_CONNECTIONS_TEXT)).toEqual([]);
  });

  it("英文界面不出现汉字", async () => {
    useLanguageStore.setState({ language: "en" });
    render(<AiConnectionForm presets={presets} onSaved={() => {}} />);
    await waitFor(() => {
      const html = document.body.innerHTML;
      expect(/[\u4e00-\u9fff]/.test(html)).toBe(false);
    });
  });

  it("选预设自动填协议 / base_url / 名称 / 默认模型，本地预设显示「本机」标签", () => {
    render(<AiConnectionForm presets={presets} onSaved={() => {}} />);
    const presetSelect = screen.getByLabelText("预设") as HTMLSelectElement;
    // 默认选第一个预设
    expect((screen.getByRole("radio", { name: "Anthropic" }) as HTMLInputElement).checked).toBe(true);
    expect(getByAria("名称").value).toBe("Anthropic Official");
    fireEvent.change(presetSelect, { target: { value: "ollama" } });
    expect((screen.getByRole("radio", { name: "OpenAI 兼容" }) as HTMLInputElement).checked).toBe(true);
    expect(getByAria("Base URL").value).toBe("http://127.0.0.1:11434/v1");
    expect(getByAria("名称").value).toBe("Ollama Local");
    expect(getByAria("模型").value).toBe("qwen3:8b");
    expect(presetSelect.selectedOptions[0].textContent).toContain("本机");
    // requires_key=false 标注「可留空」
    expect(screen.getByText("可留空")).toBeTruthy();
  });

  it("自定义预设全部为空", () => {
    render(<AiConnectionForm presets={presets} onSaved={() => {}} />);
    fireEvent.change(getByAria("预设"), { target: { value: "__custom__" } });
    expect(getByAria("名称").value).toBe("");
    expect(getByAria("Base URL").value).toBe("");
    expect(getByAria("模型").value).toBe("");
  });

  it("校验错误：缺名称、ftp:// 地址、openai_compatible 缺 base_url", async () => {
    render(<AiConnectionForm presets={presets} onSaved={() => {}} />);
    // 自定义 + OpenAI 兼容：缺名称、缺 base_url、缺模型
    fireEvent.change(getByAria("预设"), { target: { value: "__custom__" } });
    fireEvent.click(screen.getByRole("radio", { name: "OpenAI 兼容" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("请填写名称")).toBeTruthy();
    expect(screen.getByText("OpenAI 兼容协议的 Base URL 必填")).toBeTruthy();
    expect(screen.getByText("请填写模型")).toBeTruthy();
    // ftp:// 地址
    fireEvent.change(getByAria("Base URL"), { target: { value: "ftp://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("Base URL 必须以 http:// 或 https:// 开头")).toBeTruthy();
    expect(mocks.createConnection).not.toHaveBeenCalled();
  });

  it("编辑模式空 API Key 不发送 api_key 字段", async () => {
    mocks.updateConnection.mockResolvedValueOnce(savedConn);
    const onSaved = vi.fn();
    render(<AiConnectionForm presets={presets} initial={savedConn} onSaved={onSaved} />);
    expect(getByAria("名称").value).toBe("我的连接");
    expect(screen.getByText(/已保存 ••••/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(savedConn));
    const body = mocks.updateConnection.mock.calls[0][1];
    expect("api_key" in body).toBe(false);
    expect(mocks.updateConnection).toHaveBeenCalledWith("abc123", expect.anything());
  });

  it("获取模型列表：推荐置顶、kind=other 折叠、搜索过滤", async () => {
    mocks.updateConnection.mockResolvedValueOnce(savedConn);
    render(<AiConnectionForm presets={presets} initial={savedConn} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "获取模型列表" }));
    await screen.findByText("claude-sonnet-4");
    // 推荐模型置顶（列表中第一个出现的是推荐项）
    const listText = screen.getByTestId("ai-connection-form").textContent ?? "";
    const posRecommended = listText.indexOf("claude-sonnet-4");
    const posHaiku = listText.indexOf("claude-haiku-4");
    expect(posRecommended).toBeGreaterThan(-1);
    expect(posRecommended).toBeLessThan(posHaiku);
    // other 折叠
    expect(screen.getByText(/其他模型/)).toBeTruthy();
    expect(screen.queryByText("bge-m3")).toBeNull();
    fireEvent.click(screen.getByText(/其他模型/));
    expect(screen.getByText("bge-m3")).toBeTruthy();
    // 搜索过滤
    fireEvent.change(getByAria("搜索模型…"), { target: { value: "haiku" } });
    expect(screen.queryByText("claude-sonnet-4")).toBeNull();
    expect(screen.getByText("claude-haiku-4")).toBeTruthy();
  });

  it("新建时按钮禁用并提示；「保存并获取模型列表」先 create 再 listModels", async () => {
    mocks.createConnection.mockResolvedValueOnce({ ...savedConn, id: "new1" });
    const onSaved = vi.fn();
    render(<AiConnectionForm presets={presets} onSaved={onSaved} />);
    expect(screen.getByText("保存后可获取模型列表")).toBeTruthy();
    const fetchBtn = screen.getByRole("button", { name: "获取模型列表" }) as HTMLButtonElement;
    expect(fetchBtn.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "保存并获取模型列表" }));
    await waitFor(() => expect(mocks.listModels).toHaveBeenCalledWith("new1", undefined));
    expect(mocks.createConnection).toHaveBeenCalledTimes(1);
    await screen.findByText("claude-sonnet-4");
    // 表单留在原地展示列表，不通知外层收起；再点「保存」走更新，然后才通知
    expect(onSaved).not.toHaveBeenCalled();
    mocks.updateConnection.mockResolvedValueOnce({ ...savedConn, id: "new1" });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mocks.updateConnection.mock.calls[0][0]).toBe("new1");
    expect(mocks.createConnection).toHaveBeenCalledTimes(1);
  });

  it("error_code 时回退到推荐模型并可手填", async () => {
    mocks.listModels.mockResolvedValueOnce({
      models: onlineModels,
      recommended: ["claude-sonnet-4"],
      cached: false,
      error_code: "auth_failed",
    });
    render(<AiConnectionForm presets={presets} initial={savedConn} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "获取模型列表" }));
    await screen.findByText(/获取失败/);
    expect(screen.getByText("claude-sonnet-4")).toBeTruthy();
    expect(screen.queryByText("claude-haiku-4")).toBeNull();
    expect(screen.queryByText(/其他模型/)).toBeNull();
    // 仍可手填
    fireEvent.change(getByAria("模型"), { target: { value: "my-custom-model" } });
    expect(getByAria("模型").value).toBe("my-custom-model");
  });

  it("模型不在在线列表时显示保留提示；刷新按钮带 refresh=true", async () => {
    render(<AiConnectionForm presets={presets} initial={savedConn} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "获取模型列表" }));
    await screen.findByText("claude-sonnet-4");
    fireEvent.change(getByAria("模型"), { target: { value: "gone-model" } });
    expect(screen.getByText("该模型不在在线列表中（可能已下架或改名），仍可保留")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await waitFor(() => expect(mocks.listModels).toHaveBeenCalledWith("abc123", true));
  });

  it("测试连接显示 no_tools 提示", async () => {
    mocks.testConnection.mockResolvedValueOnce({
      ok: true, code: "no_tools", tools_supported: false, latency_ms: 100, checked_at: 1,
    });
    render(<AiConnectionForm presets={presets} initial={savedConn} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));
    await screen.findByText("模型不支持工具调用");
    expect(screen.getByText("该模型不支持工具调用，请换一个模型")).toBeTruthy();
    expect(mocks.testConnection).toHaveBeenCalledWith("abc123", "claude-sonnet-4");
  });

  it("后端 400 按 detail 映射三语提示，未知 detail 显示通用失败文案", async () => {
    mocks.updateConnection.mockRejectedValueOnce({ response: { status: 400, data: { detail: "name_too_long" } } });
    render(<AiConnectionForm presets={presets} initial={savedConn} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("名称过长")).toBeTruthy();

    mocks.updateConnection.mockRejectedValueOnce({ response: { status: 400, data: { detail: "whatever_unknown" } } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("保存失败")).toBeTruthy();
    expect(screen.queryByText("名称过长")).toBeNull();
  });
});
