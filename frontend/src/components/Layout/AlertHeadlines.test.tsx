/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("../../api/client", () => ({ default: { get } }));

import AlertHeadlines, { pickHeadlines, resetHeadlineCache, type HeadlineItem } from "./AlertHeadlines";
import { useLanguageStore } from "../../i18n/store";
import { useUIStore } from "../../store/uiStore";
import { useNewsStore } from "../../store/newsStore";
import { ALERTS } from "../../i18n/catalogs/alerts";
import { incompleteIds } from "../../i18n/catalog";

const NOW = 1_800_000_000;
const h = (id: string, o: Partial<HeadlineItem> = {}): HeadlineItem =>
  ({ id, title: `T ${id}`, url: `https://x.org/${id}`, source_name: id.toUpperCase(), tier: 2, time_ts: NOW, cluster_size: 1, ...o });

beforeEach(() => {
  get.mockReset(); resetHeadlineCache();
  useLanguageStore.setState({ language: "zh-CN" });
  useNewsStore.setState({ groups: null });
  useUIStore.setState({ sidebarTab: null });
});
afterEach(() => cleanup());

describe("要闻挑选", () => {
  it("同一事件只留一条：可信等级高者优先，其次最新", () => {
    const out = pickHeadlines([
      h("a", { cluster_id: "s1", cluster_size: 3, tier: 2, time_ts: NOW }),
      h("b", { cluster_id: "s1", cluster_size: 3, tier: 1, time_ts: NOW - 900 }),
      h("c", { cluster_id: "s1", cluster_size: 3, tier: 2, time_ts: NOW + 60 }),
    ]);
    expect(out.map((i) => i.id)).toEqual(["b"]);
  });

  it("多家报道的排前面，再按家数、时间排序，最多 5 条", () => {
    const out = pickHeadlines([
      h("fresh1", { time_ts: NOW }),
      h("multi2", { cluster_id: "m2", cluster_size: 2, time_ts: NOW - 3600 }),
      h("multi5", { cluster_id: "m5", cluster_size: 5, time_ts: NOW - 7200 }),
      h("fresh2", { time_ts: NOW - 60 }),
      h("fresh3", { time_ts: NOW - 120 }),
      h("fresh4", { time_ts: NOW - 180 }),
    ]);
    expect(out.map((i) => i.id)).toEqual(["multi5", "multi2", "fresh1", "fresh2", "fresh3"]);
  });
});

describe("要闻栏", () => {
  it("请求 tier ≤ 2 近 12 小时的新闻并显示家数与原文链接", async () => {
    get.mockResolvedValueOnce({ data: { items: [h("a", { cluster_id: "s", cluster_size: 4, title: "Big story" })] } });
    render(<AlertHeadlines ago={() => "1 分钟前"} />);
    const link = await screen.findByRole("link", { name: "Big story" });
    expect(link.getAttribute("href")).toBe("https://x.org/a");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("4 家报道")).toBeTruthy();
    expect(get.mock.calls[0][1].params).toMatchObject({ tier_max: 2, hours: 12 });
  });

  it("「全部新闻」切到侧栏新闻页签", async () => {
    get.mockResolvedValueOnce({ data: { items: [] } });
    render(<AlertHeadlines ago={() => ""} />);
    await screen.findByText("暂无要闻");
    fireEvent.click(screen.getByRole("button", { name: "全部新闻" }));
    expect(useUIStore.getState().sidebarTab).toBe("news");
  });

  it("5 分钟内重开不重复请求；信源组全关时整栏不显示", async () => {
    get.mockResolvedValue({ data: { items: [h("a")] } });
    render(<AlertHeadlines ago={() => ""} />);
    await screen.findByRole("link", { name: "T a" });
    cleanup();
    render(<AlertHeadlines ago={() => ""} />);
    await screen.findByRole("link", { name: "T a" });
    expect(get).toHaveBeenCalledTimes(1);
    cleanup();
    useNewsStore.setState({ groups: { general: false } });
    const { container } = render(<AlertHeadlines ago={() => ""} />);
    expect(container.textContent).toBe("");
  });

  it("请求失败显示失败提示", async () => {
    get.mockRejectedValueOnce(new Error("x"));
    render(<AlertHeadlines ago={() => ""} />);
    await waitFor(() => expect(screen.getByText("要闻获取失败")).toBeTruthy());
  });

  it("三语齐全", () => {
    expect(incompleteIds(ALERTS)).toEqual([]);
  });
});
