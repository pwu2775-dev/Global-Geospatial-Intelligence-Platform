/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchNews = vi.hoisted(() => vi.fn());
const fetchNewsSources = vi.hoisted(() => vi.fn());
const fetchNewsByCountry = vi.hoisted(() => vi.fn());
vi.mock("../../api/news", () => ({ fetchNews, fetchNewsSources, fetchNewsByCountry }));

import NewsPanel from "./NewsPanel";
import { NEWS_PANEL_TEXT } from "../../i18n/catalogs/newsPanelUi";
import { incompleteIds } from "../../i18n/catalog";
import { useLanguageStore } from "../../i18n/store";
import { useNewsStore } from "../../store/newsStore";
import { useUIStore } from "../../store/uiStore";

const now = Math.floor(Date.now() / 1000);
let idSeq = 0;
const item = (extra: Record<string, unknown> = {}) => ({
  id: `n:${idSeq++}`,
  source_id: "bbc-world",
  source_name: "BBC News (World)",
  tier: 2,
  state_affiliated: false,
  category: "politics",
  region: "global",
  lang: "en",
  title: `Headline ${idSeq}`,
  url: `https://www.bbc.com/${idSeq}`,
  summary: "Short summary.",
  time: null,
  time_ts: now - 120,
  countries: ["UA"],
  cluster_size: 1,
  ...extra,
});
// fetchNews/fetchNewsSources/fetchNewsByCountry 内部已解包 axios 的 .data，mock 直接给数据对象
const feedResp = (items: unknown[], total = items.length) =>
  Promise.resolve({ generated_at: now, window_hours: 24, items, total, sources: [], note_id: "newsNote" });
const sourcesResp = () => Promise.resolve({
  groups: ["general", "economy", "conflict", "think_tank", "official", "chinese", "japanese", "google_news"],
  tiers: {}, note_id: "newsSourcesNote",
  sources: [
    { id: "bbc-world", group: "general", terms_note_id: "rss-public", enabled_default: true },
    { id: "gn-reuters", group: "google_news", terms_note_id: "rss-personal", enabled_default: false },
  ],
});
const countryResp = () => Promise.resolve({
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [32, 49] },
      properties: { iso2: "UA", iso3: "UKR", count: 3, best_tier: 1, latest_ts: now, source_count: 2 } },
  ],
  meta: { generated_at: now, window_hours: 24, total: 3, note_id: "newsByCountryNote" },
});

beforeEach(() => {
  fetchNews.mockReset(); fetchNewsSources.mockReset(); fetchNewsByCountry.mockReset();
  fetchNewsSources.mockReturnValue(sourcesResp());
  fetchNewsByCountry.mockReturnValue(countryResp());
  fetchNews.mockReturnValue(feedResp([item()]));
  localStorage.clear();
  useLanguageStore.setState({ language: "zh-CN" });
  useNewsStore.setState({ countryFilter: null, groups: null });
});
afterEach(() => cleanup());

async function flush() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

describe("新闻面板", () => {
  it("渲染条目：tier 徽章、来源名、国家背景标注、聚类数与原文链接", async () => {
    const row = item({ state_affiliated: true, cluster_size: 3, title: "电力供应紧张" });
    fetchNews.mockReturnValue(feedResp([row]));
    render(<NewsPanel />);
    await flush();
    expect(screen.getByText("BBC News (World)")).toBeTruthy();
    expect(screen.getByText("T2")).toBeTruthy();
    expect(screen.getByText("国家背景")).toBeTruthy();
    expect(screen.getByText("另有 2 家报道")).toBeTruthy();
    const link = screen.getByText("电力供应紧张").closest("a");
    expect(link?.getAttribute("href")).toBe(row.url);
    expect(screen.getByText("阅读原文")).toBeTruthy();
  });

  it("国家背景标注悬停有含义说明", async () => {
    fetchNews.mockReturnValue(feedResp([item({ state_affiliated: true })]));
    render(<NewsPanel />);
    await flush();
    expect(screen.getByText("国家背景").getAttribute("title")).toContain("国家背景媒体");
  });

  it("分类页签与搜索词进请求参数；中文页签传 lang=zh", async () => {
    render(<NewsPanel />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "政治" }));
    await flush();
    expect(fetchNews.mock.calls[fetchNews.mock.calls.length - 1]?.[0]).toMatchObject({ category: "politics" });
    fireEvent.click(screen.getByRole("button", { name: "中文" }));
    await flush();
    expect(fetchNews.mock.calls[fetchNews.mock.calls.length - 1]?.[0]).toMatchObject({ lang: "zh" });
    fireEvent.change(screen.getByPlaceholderText("搜索标题或摘要…"), { target: { value: " sanctions " } });
    await flush();
    expect(fetchNews.mock.calls[fetchNews.mock.calls.length - 1]?.[0]).toMatchObject({ q: "sanctions", lang: "zh" });
  });

  it("图层点击联动：countryFilter 进入请求参数并可清除", async () => {
    render(<NewsPanel />);
    await act(async () => { useNewsStore.getState().setCountryFilter("UA"); });
    await flush();
    expect(fetchNews.mock.calls[fetchNews.mock.calls.length - 1]?.[0]).toMatchObject({ country: "UA" });
    const clear = screen.getByRole("button", { name: "清除国家筛选" });
    expect(clear.textContent).toContain("乌克兰");   // 国家名经 countryNames 目录转成中文
    fireEvent.click(clear);
    expect(useNewsStore.getState().countryFilter).toBeNull();
    await flush();
    expect(fetchNews.mock.calls[fetchNews.mock.calls.length - 1]?.[0].country).toBeUndefined();
  });

  it("信源组开关持久化；Google News 组默认关且常驻条款说明", async () => {
    render(<NewsPanel />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "信源设置" }));
    const gnBox = screen.getByRole("checkbox", { name: "Google News 搜索（路透/美联社等）" }) as HTMLInputElement;
    expect(gnBox.checked).toBe(false);
    expect(screen.getByText(/Google News 搜索 RSS 条款偏个人非商用/)).toBeTruthy();
    fireEvent.click(gnBox);
    expect(gnBox.checked).toBe(true);
    expect(JSON.parse(localStorage.getItem("ggip-news-groups") ?? "{}")).toEqual({ google_news: true });
    // 请求参数带上启用的组
    await flush();
    expect(fetchNews.mock.calls[fetchNews.mock.calls.length - 1]?.[0].groups).toBe("google_news");
  });

  it("全部组关闭时不发请求并提示空列表", async () => {
    render(<NewsPanel />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "信源设置" }));
    const generalBox = screen.getByRole("checkbox", { name: "国际与各大区媒体" }) as HTMLInputElement;
    expect(generalBox.checked).toBe(true);         // 目录里 general 组有 enabled_default=true
    fetchNews.mockClear();                          // 初始渲染已请求过一次，清掉再断言
    fireEvent.click(generalBox);
    await flush();
    expect(fetchNews).not.toHaveBeenCalled();
    expect(screen.getByText("时间窗内没有匹配的新闻。")).toBeTruthy();
  });

  it("url 非 http(s) 时经 safeUrl 降级，不注入危险地址", async () => {
    fetchNews.mockReturnValue(feedResp([item({ url: "javascript:alert(1)" })]));
    render(<NewsPanel />);
    await flush();
    const link = screen.getByText(/Headline/).closest("a");
    expect(link?.getAttribute("href")).toBe("#");
  });

  it("接口失败显示失败文案而不是空白", async () => {
    fetchNews.mockReturnValue(Promise.reject(new Error("boom")));
    render(<NewsPanel />);
    await flush();
    expect(screen.getByText("新闻流获取失败，请稍后重试。")).toBeTruthy();
  });

  it("单源失败如实列出（不冒充没有新闻）", async () => {
    fetchNews.mockReturnValue(Promise.resolve({
      generated_at: now, window_hours: 24, items: [item()], total: 1, note_id: "newsNote",
      sources: [{ id: "tass-en", name: "TASS", status: "failed", count: 0 }],
    }));
    render(<NewsPanel />);
    await flush();
    expect(screen.getByText(/信源状态/)).toBeTruthy();
    expect(screen.getByText(/TASS/)).toBeTruthy();
  });

  it("英文界面不出现汉字（界面 chrome；数据标题不算）", async () => {
    useLanguageStore.setState({ language: "en" });
    fetchNews.mockReturnValue(feedResp([item({ title: "English headline only" })]));
    const { container } = render(<NewsPanel />);
    await flush();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeTruthy();
    const han = /[\u3400-\u9fff\uf900-\ufaff]/u;
    // 数据里可能出现中文标题（BBC 中文源等），不算界面文案；断言交互元素 chrome 不含汉字
    for (const el of Array.from(container.querySelectorAll("button, select, option, label"))) {
      const text = el.textContent ?? "";
      expect(han.test(text) ? `chrome text: ${text}` : "").toBe("");
    }
  });
});

describe("新闻面板 i18n 目录", () => {
  it("NEWS_PANEL_TEXT 三语齐全（incompleteIds 为空）", () => {
    expect(incompleteIds(NEWS_PANEL_TEXT)).toEqual([]);
  });
});

describe("新闻面板「问 AI」", () => {
  it("点击「问 AI」把该条标题写进 agentPrompt 并切到智能体页签", async () => {
    useUIStore.setState({ agentPrompt: null, sidebarTab: null });
    fetchNews.mockReturnValue(feedResp([item({ title: "AI 提问示例标题" })]));
    render(<NewsPanel />);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "问 AI" }));
    expect(useUIStore.getState().agentPrompt).toContain("AI 提问示例标题");
    expect(useUIStore.getState().sidebarTab).toBe("agent");
  });
});
