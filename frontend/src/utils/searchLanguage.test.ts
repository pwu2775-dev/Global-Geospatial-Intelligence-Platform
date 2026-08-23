import { describe, it, expect, afterEach } from "vitest";
import { preferredSearchLanguages } from "./searchLanguage";

function stubLanguages(langs: string[]) {
  Object.defineProperty(navigator, "languages", { value: langs, configurable: true });
}

describe("preferredSearchLanguages", () => {
  afterEach(() => {
    stubLanguages(["zh-CN", "zh"]);
  });

  it("中文始终排在最前", () => {
    stubLanguages(["en-US", "en"]);
    const chain = preferredSearchLanguages();
    expect(chain.startsWith("zh-CN,zh,")).toBe(true);
  });

  it("包含浏览器语言且不重复", () => {
    stubLanguages(["zh-CN", "ja"]);
    const chain = preferredSearchLanguages().split(",");
    expect(chain.filter((l) => l === "zh-CN")).toHaveLength(1);
    expect(chain).toContain("ja");
  });

  it("末尾兜底英文", () => {
    stubLanguages(["zh-CN"]);
    const chain = preferredSearchLanguages().split(",");
    expect(chain[chain.length - 1]).toBe("en");
  });

  it("浏览器语言已含英文时不重复追加", () => {
    stubLanguages(["zh-CN", "en"]);
    const chain = preferredSearchLanguages().split(",");
    expect(chain.filter((l) => l === "en")).toHaveLength(1);
  });
});
