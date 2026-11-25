import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { preferredSearchLanguages } from "./searchLanguage";
import { useLanguageStore } from "../i18n";

function stubLanguages(langs: string[]) {
  Object.defineProperty(navigator, "languages", { value: langs, configurable: true });
}

describe("preferredSearchLanguages（随界面语言）", () => {
  beforeEach(() => useLanguageStore.setState({ language: "zh-CN", manual: true }));
  afterEach(() => {
    stubLanguages(["zh-CN", "zh"]);
    useLanguageStore.setState({ language: "zh-CN", manual: false });
  });

  it("界面语言为中文时，中文排在最前", () => {
    useLanguageStore.setState({ language: "zh-CN" });
    stubLanguages(["en-US", "en"]);
    const chain = preferredSearchLanguages();
    expect(chain.startsWith("zh-CN,zh,")).toBe(true);
  });

  it("界面语言为英文时，英文排在最前", () => {
    useLanguageStore.setState({ language: "en" });
    stubLanguages(["zh-CN", "ja"]);
    const chain = preferredSearchLanguages();
    expect(chain.startsWith("en,")).toBe(true);
  });

  it("界面语言为日文时，日文排在最前", () => {
    useLanguageStore.setState({ language: "ja" });
    stubLanguages(["zh-CN", "en"]);
    const chain = preferredSearchLanguages();
    expect(chain.startsWith("ja,")).toBe(true);
  });

  it("包含浏览器语言且不重复", () => {
    useLanguageStore.setState({ language: "zh-CN" });
    stubLanguages(["zh-CN", "ja"]);
    const chain = preferredSearchLanguages().split(",");
    expect(chain.filter((l) => l === "zh-CN")).toHaveLength(1);
    expect(chain).toContain("ja");
  });

  it("末尾兜底英文", () => {
    useLanguageStore.setState({ language: "ja" });
    stubLanguages(["zh-CN"]);
    const chain = preferredSearchLanguages().split(",");
    expect(chain[chain.length - 1]).toBe("en");
  });

  it("浏览器语言已含英文时不重复追加", () => {
    useLanguageStore.setState({ language: "zh-CN" });
    stubLanguages(["zh-CN", "en"]);
    const chain = preferredSearchLanguages().split(",");
    expect(chain.filter((l) => l === "en")).toHaveLength(1);
  });
});