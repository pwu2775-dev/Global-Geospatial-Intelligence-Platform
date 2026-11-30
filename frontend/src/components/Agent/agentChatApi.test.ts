/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientTimeContext, getSession, listSessions, parseSse, sendMessage, type ChatEvent } from "./agentChatApi";

const { apiGet } = vi.hoisted(() => ({ apiGet: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { get: apiGet, post: vi.fn(), put: vi.fn(), delete: vi.fn() } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

function fakeResponse(status: number, body?: ReadableStream<Uint8Array>): Response {
  return { ok: status >= 200 && status < 300, status, body: body ?? null } as unknown as Response;
}

describe("parseSse", () => {
  it("解析多事件块与多行 data", () => {
    const chunk = [
      "event: text",
      "data: {\"delta\":\"你好\"}",
      "",
      "event: tool_start",
      "data: {",
      "data:   \"id\": \"t1\",",
      "data:   \"name\": \"fetch\",",
      "data:   \"input_summary\": \"取数\"",
      "data: }",
      "",
      "event: notice",
      "data: {\"code\":\"stopped\"}",
      "",
      "",
    ].join("\n");
    const { events, rest } = parseSse(chunk, "");
    expect(events).toEqual([
      { type: "text", delta: "你好" },
      { type: "tool_start", id: "t1", name: "fetch", input_summary: "取数" },
      { type: "notice", code: "stopped" },
    ]);
    expect(rest).toBe("");
  });

  it("跨 chunk 拼接，不完整尾部放进 rest", () => {
    const first = "event: text\ndata: {\"delta\":\"hel";
    const partial = parseSse(first, "");
    expect(partial.events).toEqual([]);
    expect(partial.rest).toBe(first);
    const completed = parseSse('lo"}\n\n', partial.rest);
    expect(completed.events).toEqual([{ type: "text", delta: "hello" }]);
    expect(completed.rest).toBe("");
  });

  it("忽略坏 JSON、未知事件和缺少字段的事件", () => {
    const chunk = [
      "event: text",
      "data: {bad json}",
      "",
      "event: future_event",
      "data: {\"x\":1}",
      "",
      "event: error",
      "data: {\"code\":\"network\"}",
      "",
      "event: done",
      "data: {\"stop_reason\":\"end_turn\",\"usage\":{\"input_tokens\":1,\"output_tokens\":2,\"cache_read_input_tokens\":0}}",
      "",
      "",
    ].join("\n");
    const { events } = parseSse(chunk, "");
    expect(events).toEqual([
      { type: "done", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0 } },
    ]);
  });
});

describe("sendMessage", () => {
  it("逐块读取并按事件顺序回调", async () => {
    const sse = [
      "event: thinking",
      "data: {\"delta\":\"推理\"}",
      "",
      "event: text",
      "data: {\"delta\":\"答案\"}",
      "",
      "event: tool_end",
      "data: {\"id\":\"t1\",\"status\":\"ok\",\"duration_ms\":12}",
      "",
      "",
    ].join("\n");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => fakeResponse(200, streamOf(sse.slice(0, 21), sse.slice(21))));
    vi.stubGlobal("fetch", fetchMock);
    const seen: ChatEvent[] = [];
    await sendMessage("s1", "问题", "zh-CN", (event) => seen.push(event));
    expect(seen).toEqual([
      { type: "thinking", delta: "推理" },
      { type: "text", delta: "答案" },
      { type: "tool_end", id: "t1", status: "ok", duration_ms: 12 },
    ]);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/agent\/chat\/sessions\/s1\/messages$/);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "问题", lang: "zh-CN", ...clientTimeContext() }),
    });
  });

  it("非 2xx 转成 http_<status> 错误，5xx 可重试", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => fakeResponse(503)));
    const seen: ChatEvent[] = [];
    await sendMessage("s1", "问题", "en", (event) => seen.push(event));
    expect(seen).toEqual([{ type: "error", code: "http_503", retryable: true }]);
  });

  it("abort 不报 network", async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError");
      return fakeResponse(200, streamOf(""));
    }));
    const onEvent = vi.fn();
    await sendMessage("s1", "问题", "en", onEvent, controller.signal);
    expect(onEvent).not.toHaveBeenCalled();
  });
});


describe("REST 契约（与后端 agent_chat.py 一致）", () => {
  it("getSession 解开 { session: {..., messages} } 外层", async () => {
    apiGet.mockResolvedValueOnce({ data: { session: { id: "s1", title: "T", messages: [{ role: "user", parts: [{ type: "text", text: "hi" }], created_at: 1 }] } } });
    const s = await getSession("s1");
    expect(s.id).toBe("s1");
    expect(s.messages).toHaveLength(1);
  });

  it("listSessions 取 sessions 数组", async () => {
    apiGet.mockResolvedValueOnce({ data: { sessions: [{ id: "a" }] } });
    expect((await listSessions()).map((x) => x.id)).toEqual(["a"]);
  });
});

describe("时间上下文", () => {
  it("发送消息时带上时区与 UTC 偏移", async () => {
    const fetchMock = vi.fn(async () => fakeResponse(200, streamOf("event: done\ndata: {}\n\n")));
    vi.stubGlobal("fetch", fetchMock);
    await sendMessage("s1", "现在几点", "zh-CN", () => {});
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.text).toBe("现在几点");
    expect(typeof body.tz_offset_min).toBe("number");
    expect(body.tz_offset_min).toBe(-new Date().getTimezoneOffset());
  });
});
