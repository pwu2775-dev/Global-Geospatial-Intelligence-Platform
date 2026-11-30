/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import ChatMarkdown from "./ChatMarkdown";

afterEach(() => cleanup());

it("渲染粗体、列表、代码块与链接", () => {
  const { container } = render(<ChatMarkdown text={"# 标题\n\n这里 **重要** 和 *强调*。\n\n- 第一项\n- 第二项\n\n```\nconst x = 1;\n```\n\n[示例](https://example.com)"} />);
  expect(screen.getByText("重要").tagName).toBe("STRONG");
  expect(screen.getByText("强调").tagName).toBe("EM");
  expect(screen.getByText("标题").tagName).toBe("H1");
  expect(container.querySelectorAll("li")).toHaveLength(2);
  expect(container.querySelector("pre")?.textContent).toBe("const x = 1;");
  const link = screen.getByRole("link", { name: "示例" });
  expect(link.getAttribute("href")).toBe("https://example.com");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
});

it("有序列表使用 ol", () => {
  const { container } = render(<ChatMarkdown text={"1. 甲\n2. 乙"} />);
  expect(container.querySelector("ol")?.querySelectorAll("li")).toHaveLength(2);
});

it("原始 HTML 当普通文本显示", () => {
  const { container } = render(<ChatMarkdown text="<script>alert(1)</script>" />);
  expect(screen.getByText("<script>alert(1)</script>")).toBeTruthy();
  expect(container.querySelector("script")).toBeNull();
});

it("javascript: 链接不生成 href", () => {
  const { container } = render(<ChatMarkdown text="[点我](javascript:alert(1))" />);
  expect(container.querySelector("a")).toBeNull();
  expect(container.textContent).toContain("点我");
  expect(container.innerHTML).not.toContain("javascript:");
});

describe("表格", () => {
  it("渲染 GFM 表格：表头、对齐、行内格式、缺格补空；宽表格包在可横向滚动的容器里", () => {
    const md = "中山天气：\n| 项目 | 数值 |\n|:---|---:|\n| **天气** | 晴 |\n| 气温 | 19.9°C |\n| 风 |\n\n总结";
    const { container } = render(<ChatMarkdown text={md} />);
    const table = container.querySelector("table")!;
    expect(table).toBeTruthy();
    expect([...table.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["项目", "数值"]);
    const rows = table.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector("strong")?.textContent).toBe("天气");
    expect((rows[1].querySelectorAll("td")[1] as HTMLElement).style.textAlign).toBe("right");
    expect(rows[2].querySelectorAll("td")).toHaveLength(2);
    expect((table.parentElement as HTMLElement).style.overflowX).toBe("auto");
    expect(container.textContent).toContain("中山天气：");
    expect(container.textContent).toContain("总结");
  });

  it("没有分隔行的 | 文本不当表格；\| 是转义竖线", () => {
    const { container } = render(<ChatMarkdown text={"a | b\nc | d"} />);
    expect(container.querySelector("table")).toBeNull();
    const { container: c2 } = render(<ChatMarkdown text={String.raw`| x |
|---|
| a \| b |`} />);
    expect(c2.querySelector("td")?.textContent).toBe("a | b");
  });
});
