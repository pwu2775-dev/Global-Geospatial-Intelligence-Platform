/**
 * utils/html 的安全断言。
 *
 * 这些用例锁定的是真实攻击面：OSM/Overpass 的 tag 键值、GDELT 新闻标题、
 * ReliefWeb/WHO 通报、NWS 预警正文均可由外部写入并进入 setHTML。
 *
 * 运行：npx vitest run src/utils/html.test.ts
 */

import { describe, it, expect } from "vitest";
import { esc, safeUrl, row } from "./html";

describe("esc", () => {
  it("转义全部 HTML 元字符", () => {
    expect(esc(`<script>alert(1)</script>`))
      .toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(esc(`" onmouseover="alert(1)`))
      .toBe("&quot; onmouseover=&quot;alert(1)");
    expect(esc(`' onerror='x`)).toBe("&#39; onerror=&#39;x");
    expect(esc("a & b")).toBe("a &amp; b");
  });

  it("中和 OSM tag 里的图片 onerror 载荷", () => {
    // 任何人都能把这段写进 OSM 的 name 标签
    expect(esc(`<img src=x onerror=alert(document.cookie)>`))
      .not.toContain("<img");
  });

  it("空值走占位符，可自定义", () => {
    expect(esc(null)).toBe("—");
    expect(esc(undefined)).toBe("—");
    expect(esc(null, "")).toBe("");
    expect(esc(0)).toBe("0");       // 0 是有效值，不能被当成空
    expect(esc(false)).toBe("false");
  });
});

describe("safeUrl", () => {
  it("放行正常 http(s) 与协议相对地址", () => {
    expect(safeUrl("https://reliefweb.int/report/1")).toBe("https://reliefweb.int/report/1");
    expect(safeUrl("http://example.org")).toBe("http://example.org");
    expect(safeUrl("//cdn.example.org/a.png")).toBe("//cdn.example.org/a.png");
  });

  it("阻断可执行伪协议", () => {
    expect(safeUrl("javascript:alert(1)")).toBe("#");
    expect(safeUrl("JaVaScRiPt:alert(1)")).toBe("#");
    expect(safeUrl("data:text/html,<script>alert(1)</script>")).toBe("#");
    expect(safeUrl("vbscript:msgbox(1)")).toBe("#");
    expect(safeUrl("file:///etc/passwd")).toBe("#");
  });

  it("阻断用控制字符/空白分片的绕过", () => {
    expect(safeUrl("java\tscript:alert(1)")).toBe("#");
    expect(safeUrl("java\nscript:alert(1)")).toBe("#");
    expect(safeUrl("java\0script:alert(1)")).toBe("#");
    expect(safeUrl("  javascript:alert(1)")).toBe("#");
  });

  it("空值与非串输入降级为 #", () => {
    expect(safeUrl(null)).toBe("#");
    expect(safeUrl(undefined)).toBe("#");
    expect(safeUrl("")).toBe("#");
    expect(safeUrl("   ")).toBe("#");
  });

  it("放行的 URL 仍做 HTML 转义，防止跳出 href 属性", () => {
    expect(safeUrl(`https://e.org/"><script>alert(1)</script>`))
      .not.toContain('"');
  });
});

describe("row", () => {
  it("键与值都转义 —— OSM 的 tag 键同样是世界可写的", () => {
    const html = row(`k"><img src=x onerror=alert(1)>`, `<b>v</b>`);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain('<div class="row">');
  });

  it("空值渲染占位符，空标签渲染空串", () => {
    expect(row("高度", null)).toContain("—");
    expect(row(null, "x")).toContain('<span class="label"></span>');
  });
});
