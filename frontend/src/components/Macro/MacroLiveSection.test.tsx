// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MacroLiveSection, { RollingNumber, viewportBbox } from "./MacroLiveSection";
import { useLanguageStore } from "../../i18n";
import {
  fetchMacroLive, fetchMacroLiveFeed,
  type MacroLiveCount, type MacroLiveDaily, type MacroLiveFeedResponse, type MacroLiveResponse,
} from "../../api/macroLive";

const mapState = vi.hoisted(() => ({ longitude: 10, latitude: 20, zoom: 5, flyTo: vi.fn() }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (selector: (state: typeof mapState) => unknown) => selector(mapState),
}));
vi.mock("../../api/macroLive", () => ({ fetchMacroLive: vi.fn(), fetchMacroLiveFeed: vi.fn() }));

const baseCounts = (): MacroLiveCount[] => [
  { id: "flights", label: "全球在线航班", unit: "架", group: "second", source: "OpenSky ADS-B 聚合", coverage: "全球站网", method: "ADS-B", status: "ok", value: 7907, airborne: 7040, on_ground: 867, observed_at: 1792805240 },
  { id: "ships", label: "全球在线船舶", unit: "艘", group: "second", source: "AISStream", coverage: "沿海站网", method: "AIS", status: "ok", value: 1234, by_type: { cargo: 12 }, observed_at: 1792805240 },
  { id: "earthquakes", label: "24h M4.5+ 地震", unit: "次", group: "minute", source: "USGS", coverage: "全球", method: "目录", status: "ok", value: 21 },
  { id: "cyclones", label: "活跃热带气旋", unit: "个", group: "minute", source: "GDACS", coverage: "全球", method: "目录", status: "ok", value: 4 },
  { id: "fires", label: "活动火点", unit: "处", group: "minute", source: "NASA FIRMS", coverage: "全球", method: "NRT", status: "ok", value: 0 },
  { id: "outages", label: "24h 断网国家数", unit: "国", group: "minute", source: "IODA", coverage: "全球", method: "聚合", status: "ok", value: 43 },
  { id: "hazards", label: "开放灾害事件", unit: "起", group: "minute", source: "GDACS", coverage: "全球", method: "目录", status: "ok", value: 500 },
];

const lastBbox = () => {
  const calls = vi.mocked(fetchMacroLive).mock.calls;
  return calls[calls.length - 1]?.[0];
};

const baseDaily = (): MacroLiveDaily[] => [
  { id: "nasdaq", label: "纳斯达克综合指数", unit: "点", source: "Nasdaq / FRED", value: 25955.34, change_pct: -0.21, date: "2026-10-23", status: "ok",
    mini_history: [{ date: "2026-10-22", value: 26010 }, { date: "2026-10-23", value: 25955.34 }] },
  { id: "us_mkt_rate", label: "美国国债平均利率", unit: "%", source: "U.S. Treasury FiscalData（月频）", value: 3.518, change_pct: null, date: "2026-09-30", status: "ok", mini_history: [] },
  { id: "usdebt", label: "美国联邦债务", unit: "美元", source: "U.S. Treasury FiscalData", value: 40444342709389.15, change_pct: 0.08, date: "2026-10-22", status: "ok", mini_history: [] },
  { id: "rwtc", label: "WTI 原油现货", unit: "美元/桶", source: "EIA", value: null, change_pct: null, date: null, status: "unconfigured", mini_history: [] },
];

const baseFeed = (over: Partial<MacroLiveFeedResponse> = {}): MacroLiveFeedResponse => ({
  generated_at: 1792805247.2,
  window_hours: 12,
  total: 3,
  items: [
    { id: "usgs:1", category: "quake", source: "usgs", source_name: "USGS", title: "M5.8 地震 · Bouvet Island region",
      url: "https://example.org/q", time: "2026-10-24T15:24:19Z", time_ts: 1792805059, detail: "震级 5.8", lat: -54.03, lon: 7.01, severity: "M5.8" },
    { id: "aljazeera:2", category: "news", source: "aljazeera", source_name: "半岛电视台", title: "Security forces deploy as Milan braces for protests",
      url: "https://example.org/n", time: "2026-10-24T15:05:58Z", time_ts: 1792803958, detail: "RSS 新闻源", lat: null, lon: null, severity: null },
    { id: "kev:3", category: "cyber", source: "kev", source_name: "CISA KEV", title: "CVE-2026-1 · 某产品",
      url: null, time: null, time_ts: null, detail: "CISA 已知被利用漏洞", lat: null, lon: null, severity: null },
  ],
  categories: [
    { id: "news", label: "新闻", count: 1 },
    { id: "tech", label: "科技", count: 0 },
    { id: "disaster", label: "灾害", count: 0 },
    { id: "health", label: "健康", count: 0 },
    { id: "nature", label: "自然事件", count: 0 },
    { id: "quake", label: "地震", count: 1 },
    { id: "network", label: "断网", count: 0 },
    { id: "cyber", label: "漏洞威胁", count: 1 },
  ],
  sources: [
    { id: "gdelt", name: "GDELT", status: "throttled", count: 0 },
    { id: "usgs", name: "USGS", status: "ok", count: 1 },
    { id: "gdacs", name: "GDACS", status: "failed", count: 0 },
    { id: "hn", name: "Hacker News", status: "ok", count: 0 },
  ],
  note: "新闻条目由 GDELT 按主题词机器筛选，未经人工核实。",
  ...over,
});

const response = (over: Partial<MacroLiveResponse> = {}): MacroLiveResponse => ({
  generated_at: 1792805247.2,
  scope: "global",
  bbox: null,
  counts: baseCounts(),
  daily: baseDaily(),
  note: "观测值非全量：秒级源受站网覆盖影响；分钟级源仍是全球计数，不随范围过滤。",
  ...over,
});

beforeEach(() => {
  vi.mocked(fetchMacroLiveFeed).mockResolvedValue(baseFeed());
});

afterEach(() => {
  cleanup();
  useLanguageStore.setState({ language: "zh-CN", manual: false });
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe("MacroLiveSection", () => {
  it.each([["en", "Flights observed worldwide", "M5.8 earthquake · Bouvet Island region"], ["ja", "世界の観測航空機", "M5.8 地震 · Bouvet Island region"]] as const)("renders structured data in %s", async (language, label, title) => {
    useLanguageStore.setState({ language, manual: true });
    const count = { ...baseCounts()[0], label_id: "live.count.flights.label" };
    const feed = baseFeed();
    feed.items[0] = { ...feed.items[0], title_id: "feed.title.quake", title_params: { magnitude: "5.8", place: "Bouvet Island region" } };
    vi.mocked(fetchMacroLive).mockResolvedValue(response({ counts: [count] }));
    vi.mocked(fetchMacroLiveFeed).mockResolvedValue(feed);
    render(<MacroLiveSection />);
    expect(await screen.findByText(label)).toBeTruthy();
    expect(await screen.findByText(title)).toBeTruthy();
  });
  it("renders seven count cards with the flight air/ground split", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    await screen.findByTestId("macro-live-card-flights");
    expect(screen.getAllByTestId(/^macro-live-card-/)).toHaveLength(7);
    const flights = screen.getByTestId("macro-live-card-flights");
    expect(within(flights).getByText("7,907")).toBeTruthy();
    expect(within(flights).getByText(/空中 7,040 \/ 地面 867/)).toBeTruthy();
    expect(within(flights).getByText("秒级")).toBeTruthy();
    expect(within(screen.getByTestId("macro-live-card-earthquakes")).getByText("分钟级")).toBeTruthy();
    expect(screen.getByTestId("macro-live-note").textContent).toContain("观测值非全量");
  });

  it("keeps failed, unconfigured and null distinct from a legitimate zero", async () => {
    const counts = baseCounts();
    counts[1] = { ...counts[1], status: "failed", value: null, by_type: {} };
    counts[3] = { ...counts[3], status: "unconfigured", value: null };
    counts[4] = { ...counts[4], value: 0 };
    vi.mocked(fetchMacroLive).mockResolvedValue(response({ counts }));
    render(<MacroLiveSection />);
    const ships = await screen.findByTestId("macro-live-card-ships");
    expect(within(ships).getByText("不可用")).toBeTruthy();
    expect(within(ships).queryByText("0")).toBeNull();
    expect(within(screen.getByTestId("macro-live-card-cyclones")).getByText("未配置")).toBeTruthy();
    const fires = screen.getByTestId("macro-live-card-fires");
    expect(within(fires).getByText("0")).toBeTruthy();
    expect(within(fires).queryByText("不可用")).toBeNull();
  });

  it("passes global, viewport and custom bboxes to the API", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    await waitFor(() => expect(fetchMacroLive).toHaveBeenCalled());
    expect(vi.mocked(fetchMacroLive).mock.calls[0][0]).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "当前视口" }));
    const expectedViewport = viewportBbox(mapState.longitude, mapState.latitude, mapState.zoom);
    expect(expectedViewport).not.toBeNull();
    await waitFor(() => expect(lastBbox()).toEqual(expectedViewport));

    fireEvent.click(screen.getByRole("button", { name: "自定义" }));
    await waitFor(() => expect(lastBbox()).toHaveLength(4));
    fireEvent.change(screen.getByLabelText("最小经度"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("最小纬度"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("最大经度"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("最大纬度"), { target: { value: "40" } });
    await waitFor(() => expect(lastBbox()).toEqual([10, 20, 30, 40]));
  });

  it("appends polling samples and gives every metric its own sparkline", async () => {
    vi.useFakeTimers();
    const first = response({ generated_at: 1792805247 });
    const second = response({
      generated_at: 1792805257,
      counts: baseCounts().map(c => c.id === "flights" ? { ...c, value: 8000 } : c.id === "ships" ? { ...c, value: 1300 } : c.id === "earthquakes" ? { ...c, value: 25 } : c),
    });
    vi.mocked(fetchMacroLive).mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    render(<MacroLiveSection />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByTestId("macro-live-buffer").getAttribute("data-points")).toBe("1");

    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(screen.getByTestId("macro-live-buffer").getAttribute("data-points")).toBe("2");

    // 秒级与分钟级指标都有各自的迷你趋势（不再只有航班/船舶有一张大图）
    for (const id of ["flights", "ships", "earthquakes", "cyclones", "outages"]) {
      const spark = screen.getByTestId(`macro-live-spark-${id}`);
      expect(spark.querySelector("polyline")).toBeTruthy();
    }
  });

  it("renders daily metrics with change sign, and never writes 0 for missing values", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    const daily = await screen.findByTestId("macro-live-daily");
    expect(within(daily).getByTestId("macro-live-daily-nasdaq")).toBeTruthy();
    expect(within(daily).getByText("25,955.34")).toBeTruthy();
    // 下跌显示负号
    expect(within(daily).getByTestId("macro-live-daily-change-nasdaq").textContent).toBe("-0.21%");
    // 缺失变化 → —
    expect(within(daily).getByTestId("macro-live-daily-change-us_mkt_rate").textContent).toBe("—");
    // unconfigured 的 WTI 显示「未配置」，不是 0
    const wti = within(daily).getByTestId("macro-live-daily-rwtc");
    expect(within(wti).getByText("未配置")).toBeTruthy();
    expect(within(wti).queryByText("0")).toBeNull();
  });

  it("compacts very large daily values so they cannot overflow the card", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    const debt = await screen.findByTestId("macro-live-daily-usdebt");
    // 40 万亿级债务用紧凑写法，避免在窄卡片里被截断
    expect(within(debt).getByText("40.44 万亿")).toBeTruthy();
    // 精确值仍可通过 title 读取
    const value = within(debt).getByTestId("macro-live-daily-value-usdebt");
    expect(value.getAttribute("title")).toBe("40,444,342,709,389.15");
  });

  it("keeps cached data and stops polling while the tab is inactive", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    const { rerender } = render(<MacroLiveSection active />);
    await screen.findByTestId("macro-live-value-flights");
    const before = vi.mocked(fetchMacroLive).mock.calls.length;

    rerender(<MacroLiveSection active={false} />);
    // 切走时保留已加载的数据，不回到「加载中」
    expect(screen.getByTestId("macro-live-value-flights")).toBeTruthy();
    expect(screen.queryByText("正在获取实时计数…")).toBeNull();

    await act(async () => { await Promise.resolve(); });
    expect(vi.mocked(fetchMacroLive).mock.calls.length).toBe(before);   // 未重新拉数
  });

  it("shows a loading state while the first request is pending", () => {
    vi.mocked(fetchMacroLive).mockImplementation(() => new Promise<MacroLiveResponse>(() => {}));
    render(<MacroLiveSection />);
    const statuses = screen.getAllByRole("status").map(el => el.textContent ?? "");
    expect(statuses.some(t => t.includes("正在获取实时计数"))).toBe(true);
  });

  it("surfaces request failure without crashing", async () => {
    vi.mocked(fetchMacroLive).mockRejectedValue(new Error("boom"));
    render(<MacroLiveSection />);
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("renders the intel feed with category labels and honest source statuses", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    const feed = await screen.findByTestId("macro-live-feed");
    expect(within(feed).getByText("M5.8 地震 · Bouvet Island region")).toBeTruthy();
    expect(within(feed).getByText(/Security forces deploy/)).toBeTruthy();
    expect(within(feed).getByText("CVE-2026-1 · 某产品")).toBeTruthy();
    // 类目徽标
    expect(within(feed).getAllByText("地震").length).toBeGreaterThan(0);
    expect(within(feed).getAllByText("漏洞威胁").length).toBeGreaterThan(0);
    // 源状态：限流与失败要如实区分，不能显示成「无条目」
    const status = within(feed).getByTestId("macro-feed-sources").textContent ?? "";
    expect(status).toContain("限流");
    expect(status).toContain("失败");
    expect(status).toContain("正常(1)");
    // 科技类目（Hacker News）也在类目条里
    expect(within(feed).getByTestId("macro-feed-cat-tech")).toBeTruthy();
    // 机器筛选口径提示
    expect(within(feed).getByText(/机器筛选/)).toBeTruthy();
  });

  it("refetches the feed with the selected category and window", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    await screen.findByTestId("macro-live-feed");

    fireEvent.click(screen.getByTestId("macro-feed-cat-quake"));
    await waitFor(() => {
      const calls = vi.mocked(fetchMacroLiveFeed).mock.calls;
      const last = calls[calls.length - 1]?.[0] as { categories?: string[] } | undefined;
      expect(last?.categories).toEqual(["quake"]);
    });

    fireEvent.change(screen.getByLabelText("情报流时间窗"), { target: { value: "24" } });
    await waitFor(() => {
      const calls = vi.mocked(fetchMacroLiveFeed).mock.calls;
      const last = calls[calls.length - 1]?.[0] as { hours?: number } | undefined;
      expect(last?.hours).toBe(24);
    });
  });

  it("locates a geo-tagged feed item on the map", async () => {
    vi.mocked(fetchMacroLive).mockResolvedValue(response());
    render(<MacroLiveSection />);
    await screen.findByTestId("macro-live-feed");
    fireEvent.click(screen.getByTestId("macro-feed-locate-usgs:1"));
    expect(mapState.flyTo).toHaveBeenCalledWith(-54.03, 7.01, 6);
  });
});

describe("RollingNumber 数字滚动", () => {
  const stubFrames = () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    return frames;
  };

  it("首次渲染直接显示目标值，不做从 0 起跳", () => {
    stubFrames();
    render(<RollingNumber value={7907} />);
    expect(screen.getByText("7,907")).toBeTruthy();
  });

  it("数值变化时从旧值滚动到新值，收尾严格等于目标值", () => {
    const frames = stubFrames();
    let clockMs = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clockMs);
    const { rerender } = render(<RollingNumber value={100} />);
    expect(screen.getByText("100")).toBeTruthy();

    rerender(<RollingNumber value={200} />);
    expect(frames.length).toBeGreaterThan(0);

    // 动画进行中：显示值介于旧值与新值之间（而不是直接跳到 200）
    clockMs = 310;                      // 约 620ms 的一半
    act(() => { frames.shift()!(clockMs); });
    const mid = Number(screen.getByText(/^\d/).textContent!.replace(/,/g, ""));
    expect(mid).toBeGreaterThan(100);
    expect(mid).toBeLessThan(200);

    // 超过时长后收尾精确落到目标值
    clockMs = 2000;
    act(() => { frames.shift()!(clockMs); });
    expect(screen.getByText("200")).toBeTruthy();
  });

  it("数值不变时不启动动画；缺失值显示 — 而不是 0", () => {
    const frames = stubFrames();
    const { rerender } = render(<RollingNumber value={50} />);
    rerender(<RollingNumber value={50} />);
    expect(frames.length).toBe(0);

    rerender(<RollingNumber value={null} />);
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });
});
