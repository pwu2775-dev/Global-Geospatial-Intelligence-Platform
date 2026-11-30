/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from "vitest";
import { useUIStore } from "../store/uiStore";
import { askAi, newsPrompt, alertPrompt, briefPrompt } from "./askAi";

const han = /[\u3400-\u9fff\uf900-\ufaff]/u;

beforeEach(() => {
  useUIStore.setState({ agentPrompt: null, sidebarTab: null });
});

describe("askAi", () => {
  it("写入 agentPrompt 并切到智能体页签", () => {
    askAi("hello");
    expect(useUIStore.getState().agentPrompt).toBe("hello");
    expect(useUIStore.getState().sidebarTab).toBe("agent");
  });
});

describe("newsPrompt", () => {
  it("三语都填入了标题、来源与链接", () => {
    for (const lang of ["zh-CN", "en", "ja"] as const) {
      const p = newsPrompt({ title: "TITLE-X", source_name: "SRC-Y", url: "https://e.example/z", time: "2026-11-30" }, lang);
      expect(p).toContain("TITLE-X");
      expect(p).toContain("SRC-Y");
      expect(p).toContain("https://e.example/z");
    }
  });

  it("缺链接时整行省略", () => {
    const p = newsPrompt({ title: "T", source_name: "S", url: null }, "zh-CN");
    expect(p).not.toContain("链接");
    expect(p).not.toContain("http");
  });

  it("缺来源与时间时省略来源行", () => {
    const p = newsPrompt({ title: "T", url: "https://e.example/1" }, "zh-CN");
    expect(p).not.toContain("来源");
  });

  it("只有来源时不留空括号", () => {
    const p = newsPrompt({ title: "T", source_name: "OnlySrc" }, "zh-CN");
    expect(p).toContain("来源：OnlySrc");
    expect(p).not.toContain("（）");
  });

  it("英文模板不含汉字", () => {
    const p = newsPrompt({ title: "T", source_name: "S", url: "https://e.example/1", time: "today" }, "en");
    expect(han.test(p)).toBe(false);
  });
});

describe("alertPrompt", () => {
  it("包含标题、类型、级别、详情与核实要求", () => {
    const p = alertPrompt({ title: "ALERT-T", source_name: "GDACS", kind: "conflict", level: "high", detail: "DETAIL-D", url: "https://e.example/a" }, "zh-CN");
    expect(p).toContain("ALERT-T");
    expect(p).toContain("DETAIL-D");
    expect(p).toContain("严重程度");
  });

  it("缺字段时对应行省略", () => {
    const p = alertPrompt({ title: "ALERT-T" }, "zh-CN");
    expect(p).not.toContain("来源");
    expect(p).not.toContain("详情");
    expect(p).not.toContain("链接");
  });

  it("英文模板不含汉字", () => {
    const p = alertPrompt({ title: "A", source_name: "S", kind: "weather", level: "high", detail: "D" }, "en");
    expect(han.test(p)).toBe(false);
  });
});

describe("briefPrompt", () => {
  it("把简报正文填入模板", () => {
    const p = briefPrompt("BODY-Z", "zh-CN");
    expect(p).toContain("BODY-Z");
    expect(p).toContain("平台数据");
  });
});
