// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import BroadcastPanel from "./BroadcastPanel";
import apiClient from "../../api/client";
vi.mock("../../api/client",()=>({default:{get:vi.fn()}}));
afterEach(()=>{cleanup();vi.resetAllMocks();});

describe("广播检索错误和空结果区分",()=>{
  it("上游故障显示失败原因并可重试恢复，不能显示无结果",async()=>{
    vi.mocked(apiClient.get).mockRejectedValueOnce({response:{status:503,data:{detail:"广播目录暂不可用，请稍后重试。"}}})
      .mockResolvedValueOnce({data:{stations:[{uuid:"live",name:"测试电台",url:"https://example.com/live",country:"中国"}]}});
    render(<BroadcastPanel/>);
    expect((await screen.findByRole("alert")).textContent).toContain("广播目录暂不可用");
    expect(screen.queryByText("无结果，换个关键词或国家试试。")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"重试"}));
    expect(await screen.findByText("测试电台")).toBeTruthy();
    await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
  });
  it("成功的空列表才显示无结果",async()=>{
    vi.mocked(apiClient.get).mockResolvedValueOnce({data:{stations:[]}});
    render(<BroadcastPanel/>);
    expect(await screen.findByText("无结果，换个关键词或国家试试。")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
