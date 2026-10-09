/** @vitest-environment jsdom */

/**
 * UN/LOCODE 检索：三条件全空应只给引导、不发请求；有坐标才可定位；
 * 无坐标的行点了也不能飞（这条最重要）；覆盖率、note、错误与「没有匹配」要区分。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => vi.fn());
const lookup = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());

vi.mock("../../api/locode", () => ({ searchLocode: search, lookupLocode: lookup }));
vi.mock("../../store/mapStore", () => ({ useMapStore: { getState: () => ({ flyTo }) } }));

import LocodeSearch from "./LocodeSearch";

const HKG = {
  code: "HKHKG", country: "HK", location: "HKG", name: "Hong Kong", name_ascii: "Hong Kong",
  subdivision: "", function: "1-------", functions: ["port"], status: "AI", iata: "", date: "",
  lat: 22.3, lon: 114.2,
};
const NOC = {
  code: "XXAAA", country: "XX", location: "AAA", name: "Nowhere", name_ascii: "Nowhere",
  subdivision: "", function: "-4------", functions: ["airport"], status: "", iata: "AAA", date: "",
  lat: null, lon: null,
};
const THIRD = {
  code: "SGSIN", country: "SG", location: "SIN", name: "Singapore", name_ascii: "Singapore",
  subdivision: "", function: "1-------", functions: ["port"], status: "AI", iata: "SIN", date: "",
  lat: 1.3, lon: 103.8,
};

const WANT = "请给出关键词（代码/名称/IATA）、功能或国家至少一项";

function resp(over: Record<string, unknown> = {}) {
  return {
    query: "", function: "", country: "", limit: 50, offset: 0,
    total: 2, returned: 2,
    entries: [HKG, NOC],
    functions: [
      { id: "port", label: "港口", count: 17607 },
      { id: "airport", label: "机场", count: 9084 },
    ],
    coverage: { with_coords: 8, without_coords: 2 },
    source: "upstream",
    attribution: "UNECE（联合国欧洲经济委员会）UN/LOCODE 代码表",
    ...over,
  };
}

/** 最后一次调用的请求参数（项目 TS lib 目标不支持 Array.prototype.at）。 */
const lastParams = () => {
  const calls = search.mock.calls;
  return calls[calls.length - 1]?.[0] as Record<string, unknown>;
};

describe("LocodeSearch", () => {
  afterEach(() => {
    cleanup();
    search.mockReset();
    lookup.mockReset();
    flyTo.mockReset();
  });

  it("初始不发请求，先给引导提示", () => {
    render(<LocodeSearch />);
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText(/输入关键词、选择功能或填写国家代码开始检索/)).toBeTruthy();
  });

  it("输入关键词后按去抖发起请求并渲染结果", async () => {
    search.mockResolvedValue(resp());
    render(<LocodeSearch />);

    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "hong" } });
    await waitFor(() => expect(search).toHaveBeenCalled(), { timeout: 1500 });
    expect(lastParams()).toMatchObject({ q: "hong", offset: 0 });

    await waitFor(() => expect(screen.getByText("Hong Kong")).toBeTruthy());
    expect(screen.getByText(/共 2 条，已显示 2 条/)).toBeTruthy();
  });

  it("有坐标的行可定位；无坐标的行点了不飞", async () => {
    search.mockResolvedValue(resp());
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "hong" } });
    await waitFor(() => expect(screen.getByText("Hong Kong")).toBeTruthy());

    fireEvent.click(screen.getByTitle("在地图上定位"));
    expect(flyTo).toHaveBeenCalledTimes(1);
    expect(flyTo).toHaveBeenCalledWith(22.3, 114.2, 7);

    fireEvent.click(screen.getByTitle("上游未给该条目坐标，无法定位"));
    expect(flyTo).toHaveBeenCalledTimes(1); // 仍是 1，未被无坐标行触发
    expect(screen.getByText("无坐标")).toBeTruthy();
  });

  it("展示坐标覆盖率说明", async () => {
    search.mockResolvedValue(resp());
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "hong" } });
    await waitFor(() => expect(screen.getByText(/约 8 成条目带坐标/)).toBeTruthy());
    expect(screen.getByText(/无坐标的条目不能落图/)).toBeTruthy();
  });

  it("后端返回 note 时如实展示该说明", async () => {
    search.mockResolvedValue(resp({ entries: [], total: 0, note: WANT }));
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "x" } });
    await waitFor(() => expect(screen.getByText(WANT)).toBeTruthy());
    expect(screen.queryByText("没有匹配的代码")).toBeNull();
  });

  it("请求失败显示「暂不可用」，与「没有匹配」区分", async () => {
    search.mockRejectedValue(new Error("502"));
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "hong" } });
    await waitFor(() => expect(screen.getByText(/UN\/LOCODE 暂不可用/)).toBeTruthy());
    expect(screen.queryByText("没有匹配的代码")).toBeNull();
  });

  it("有结果但为空时显示「没有匹配的代码」", async () => {
    search.mockResolvedValue(resp({ entries: [], total: 0, returned: 0 }));
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "zzz" } });
    await waitFor(() => expect(screen.getByText("没有匹配的代码")).toBeTruthy());
    expect(screen.queryByText(/暂不可用/)).toBeNull();
  });

  it("「显示更多」以当前条数为 offset 再请求并追加", async () => {
    search.mockImplementation((p: { offset?: number }) =>
      Promise.resolve(p.offset === 0 ? resp({ total: 3 }) : resp({ offset: 2, entries: [THIRD], returned: 1, total: 3 })));
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "hong" } });
    await waitFor(() => expect(screen.getByText("Hong Kong")).toBeTruthy());

    fireEvent.click(screen.getByText(/显示更多（还有 1 条）/));
    await waitFor(() => expect(screen.getByText("Singapore")).toBeTruthy());
    expect(lastParams()).toMatchObject({ offset: 2, limit: 50 });
    expect(screen.getByText("Hong Kong")).toBeTruthy(); // 前一页没被冲掉
    expect(screen.getByText(/已显示 3 条/)).toBeTruthy();
  });

  it("本地来源提示与上游来源提示不同", async () => {
    search.mockResolvedValue(resp({ source: "local" }));
    render(<LocodeSearch />);
    fireEvent.change(screen.getByLabelText("LOCODE 关键词"), { target: { value: "hong" } });
    await waitFor(() => expect(screen.getByText("已从本地数据集读取")).toBeTruthy());
  });
});
