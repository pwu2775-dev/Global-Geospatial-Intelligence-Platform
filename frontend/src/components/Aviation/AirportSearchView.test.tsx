/** @vitest-environment jsdom */

/**
 * 机场浏览视图：默认就要有内容（全球前 50），筛选与"显示更多"都要真的带上参数重新取数。
 * 另外钉住"热门"的口径说明必须原样出现在界面上——它不是客流排名。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const browse = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());
const setSelected = vi.hoisted(() => vi.fn());

vi.mock("../../api/aviation", () => ({ browseAirports: browse }));
vi.mock("../../store/mapStore", () => ({ useMapStore: (sel: (s: unknown) => unknown) => sel({ flyTo }) }));
vi.mock("../../store/dataStore", () => ({ useDataStore: (sel: (s: unknown) => unknown) => sel({ setSelected }) }));

import AirportSearchView from "./AirportSearchView";

const A = {
  ident: "KORD", name: "Chicago O'Hare International Airport", iata: "ORD", city: "Chicago",
  country: "US", type: "large_airport", rank: 4, elev_ft: 672, sched: true, nrwy: 11,
  lon: -87.9, lat: 41.98,
};
const B = {
  ident: "ZSPD", name: "Shanghai Pudong International Airport", iata: "PVG", city: "Shanghai",
  country: "CN", type: "large_airport", rank: 4, elev_ft: 13, sched: true, nrwy: 5,
  lon: 121.8, lat: 31.14,
};
const C = {
  ident: "KDFW", name: "Dallas Fort Worth International Airport", iata: "DFW", city: "Dallas",
  country: "US", type: "large_airport", rank: 4, elev_ft: 607, sched: true, nrwy: 7,
  lon: -97.04, lat: 32.9,
};

const NOTE = "排序为启发式：有定期航班 > 有 IATA 代码 > 机场等级 > 跑道数。OurAirports 不含客流/起降量数据，这不是旅客吞吐量排名。";

function resp(over: Record<string, unknown> = {}) {
  return {
    query: "", type: "", country: "", sched: false, iata_only: false,
    limit: 50, offset: 0,
    total: 72594, returned: 2,
    airports: [A, B],
    countries: [{ code: "US", count: 25051 }, { code: "CN", count: 715 }],
    sort: "popularity",
    popularity_note: NOTE,
    types: ["large_airport", "medium_airport", "small_airport", "heliport", "seaplane_base"],
    attribution: "OurAirports（公有领域）；英文名称",
    ...over,
  };
}

/** 最后一次调用的请求参数（项目 TS lib 目标不支持 Array.prototype.at）。 */
const lastParams = () => {
  const calls = browse.mock.calls;
  return calls[calls.length - 1]?.[0] as Record<string, unknown>;
};

describe("AirportSearchView", () => {
  afterEach(() => {
    cleanup();
    browse.mockReset();
    flyTo.mockReset();
    setSelected.mockReset();
  });

  it("不输入任何条件时就列出机场，默认取前 50 座", async () => {
    browse.mockResolvedValue(resp());
    render(<AirportSearchView />);

    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());
    expect(screen.getByText("Shanghai Pudong International Airport")).toBeTruthy();
    expect(lastParams()).toMatchObject({ q: "", type: "", country: "", limit: 50, offset: 0 });
    expect(screen.getByText(/共 72,594 座，已显示 2 座/)).toBeTruthy();
  });

  it("如实标明当前用的是「热门」启发式排序，而不是客流排名", async () => {
    browse.mockResolvedValue(resp());
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText(/按「热门」排序（非客流排名）/)).toBeTruthy());
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it("切换类型与勾选筛选都会带着条件重新取数", async () => {
    browse.mockResolvedValue(resp());
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("机场类型"), { target: { value: "heliport" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ type: "heliport", offset: 0 }));

    fireEvent.click(screen.getByText("仅定期航班"));
    await waitFor(() => expect(lastParams()).toMatchObject({ sched: true }));

    fireEvent.click(screen.getByText("仅有 IATA 代码"));
    await waitFor(() => expect(lastParams()).toMatchObject({ iata_only: true }));
  });

  it("国家下拉用后端返回的 facet，并显示各国机场数", async () => {
    browse.mockResolvedValue(resp());
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());

    const sel = screen.getByLabelText("国家或地区") as HTMLSelectElement;
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(["", "US", "CN"]);
    fireEvent.change(sel, { target: { value: "CN" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ country: "CN" }));
  });

  it("关键词用相关度排序时，界面改口为「按相关度排序」", async () => {
    browse.mockResolvedValue(resp({ q: "beijing", sort: "relevance", total: 12, airports: [B] }));
    render(<AirportSearchView />);
    await waitFor(() => expect(browse).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText("机场关键词"), { target: { value: "beijing" } });
    await waitFor(() => expect(lastParams()).toMatchObject({ q: "beijing" }));
    await waitFor(() => expect(screen.getByText(/按相关度排序/)).toBeTruthy());
    expect(screen.queryByText(/按「热门」排序/)).toBeNull();
  });

  it("「显示更多」按已加载数量作为偏移继续取，并追加到列表", async () => {
    browse.mockImplementation((p: { offset?: number }) =>
      Promise.resolve(p.offset === 0 ? resp() : resp({ offset: 2, airports: [C], returned: 1 })));
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());

    fireEvent.click(screen.getByText(/显示更多（还有 72,592 座）/));
    await waitFor(() => expect(screen.getByText("Dallas Fort Worth International Airport")).toBeTruthy());
    expect(lastParams()).toMatchObject({ offset: 2, limit: 50 });
    // 前一页不能被冲掉
    expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy();
    expect(screen.getByText(/已显示 3 座/)).toBeTruthy();
  });

  it("已全部加载完时不再出现「显示更多」", async () => {
    browse.mockResolvedValue(resp({ total: 2 }));
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());
    expect(screen.queryByText(/显示更多/)).toBeNull();
  });

  it("筛选后出现「重置」，点了会清空全部条件", async () => {
    browse.mockResolvedValue(resp());
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("机场类型"), { target: { value: "medium_airport" } });
    const reset = await screen.findByText("重置");
    fireEvent.click(reset);

    await waitFor(() => expect(lastParams()).toMatchObject({ type: "", country: "", sched: false, iata_only: false }));
    expect((screen.getByLabelText("机场类型") as HTMLSelectElement).value).toBe("");
    expect(screen.queryByText("重置")).toBeNull();
  });

  it("没有结果时说明是条件太严，而不是数据源故障", async () => {
    browse.mockResolvedValue(resp({ airports: [], returned: 0, total: 0, type: "heliport" }));
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText(/没有符合当前条件的机场/)).toBeTruthy());
    expect(screen.getByText(/也可以放宽类型或国家筛选/)).toBeTruthy();
  });

  it("取数失败时给出故障提示", async () => {
    browse.mockRejectedValue(new Error("502"));
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText(/机场数据暂不可用/)).toBeTruthy());
  });

  it("点击结果飞到机场并打开详情", async () => {
    browse.mockResolvedValue(resp());
    render(<AirportSearchView />);
    await waitFor(() => expect(screen.getByText("Chicago O'Hare International Airport")).toBeTruthy());

    fireEvent.click(screen.getByText("Chicago O'Hare International Airport"));
    expect(flyTo).toHaveBeenCalledWith(41.98, -87.9, 12);
    expect(setSelected).toHaveBeenCalledTimes(1);
    const arg = setSelected.mock.calls[0][0] as { kind: string; props: Record<string, unknown> };
    expect(arg.kind).toBe("airport");
    expect(arg.props.ident).toBe("KORD");
    expect(arg.props._lat).toBe(41.98);
  });
});
