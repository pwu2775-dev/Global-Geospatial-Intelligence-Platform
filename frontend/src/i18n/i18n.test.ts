/** @vitest-environment jsdom */

import { beforeEach, describe, expect, it } from "vitest";
import { detectLanguage, LANG_STORAGE_KEY, useLanguageStore, makeT, translate } from "./index";

describe("detectLanguage", () => {
  it("zh 系列语言 → zh-CN", () => {
    expect(detectLanguage({ language: "zh-CN", languages: ["zh-CN"] })).toBe("zh-CN");
    expect(detectLanguage({ language: "zh-TW", languages: ["zh-TW"] })).toBe("zh-CN");
    expect(detectLanguage({ language: "zh", languages: ["zh"] })).toBe("zh-CN");
  });
  it("ja 系列语言 → ja", () => {
    expect(detectLanguage({ language: "ja", languages: ["ja"] })).toBe("ja");
    expect(detectLanguage({ language: "ja-JP", languages: ["ja-JP"] })).toBe("ja");
  });
  it("其余语言 → en", () => {
    expect(detectLanguage({ language: "en-US", languages: ["en-US"] })).toBe("en");
    expect(detectLanguage({ language: "fr", languages: ["fr"] })).toBe("en");
    expect(detectLanguage({ language: "", languages: [] })).toBe("en");
  });
});

describe("language store persist", () => {
  beforeEach(() => {
    localStorage.clear();
    useLanguageStore.setState({ language: "zh-CN", manual: false });
  });

  it("手动选择后写入 localStorage 并标记 manual", () => {
    useLanguageStore.getState().setLanguage("ja");
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).state.language).toBe("ja");
    expect(useLanguageStore.getState().manual).toBe(true);
  });

  it("持久化键以 ggip- 开头", () => {
    expect(LANG_STORAGE_KEY.startsWith("ggip-")).toBe(true);
  });
});

describe("translate 回退与插值", () => {
  it("中文基准语言下返回原中文", () => {
    expect(translate("zh-CN", "common.enterMap")).toBe("进入地图");
  });
  it("英文有译文时返回英文", () => {
    expect(translate("en", "common.enterMap")).toBe("Enter Map");
  });
  it("日文缺失键回退中文", () => {
    // ja 词典里没有 "common.appName"？——不，appName 在 zh 有 "GGIP"，ja 未覆盖。回退需返回中文原文。
    expect(translate("ja", "common.appName")).toBe("GGIP");
  });
  it("插值替换 {{name}}", () => {
    expect(translate("en", "header.updatedAt", { rel: "3s ago" })).toBe("Updated 3s ago");
    expect(translate("zh-CN", "header.updatedAt", { rel: "3 秒前" })).toBe("更新于 3 秒前");
  });
  it("makeT 绑定语言", () => {
    const t = makeT("en");
    expect(t("common.enterMap")).toBe("Enter Map");
  });
});

describe("缺失键回退（dev 警告不阻塞）", () => {
  it("连中文都没有的键回退为键名本身", () => {
    expect(translate("en", "does.not.exist")).toBe("does.not.exist");
  });
});