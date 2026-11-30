/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiIcon, AiThinking } from "./AiIndicators";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("AI 图标与思考指示", () => {
  it("busy 时带脉动类名，并注入一次动画样式", () => {
    const { container } = render(<><AiIcon busy /><AiIcon /></>);
    const icons = container.querySelectorAll("svg");
    expect(icons[0].getAttribute("class")).toContain("ggip-ai-star--busy");
    expect(icons[1].getAttribute("class") ?? "").not.toContain("ggip-ai-star--busy");
    expect(document.querySelectorAll("style[data-ggip-ai]").length).toBe(1);
  });

  it("思考指示是 status 区域，3 秒后才显示已等待秒数", () => {
    vi.useFakeTimers();
    const start = Date.now();
    render(<AiThinking label="思考中…" startedAt={start} />);
    expect(screen.getByRole("status").textContent).toBe("思考中…");
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByRole("status").textContent).toContain("4s");
  });
});
