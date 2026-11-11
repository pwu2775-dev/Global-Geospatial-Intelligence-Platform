/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import SolarDetailCard from "./SolarDetailCard";
import type { BodyDetail } from "./solarTypes";

vi.mock("../../api/client", () => ({ default: { get: vi.fn() } }));
import apiClient from "../../api/client";

afterEach(() => { cleanup(); vi.resetAllMocks(); });

const detail: BodyDetail = {
  id: 699, name: "土星", en: "Saturn", type: "planet",
  radius_km: 58232, day_hours: 10.66, year_days: 10759.22, moons: 146,
  note: "以冰粒与岩屑组成的宽阔环系著称。",
  available: true, position_source: "本地 DE440 星历",
};

describe("目标详情卡", () => {
  it("加载中显示占位，返回后展示事实表参数与位置可用性", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: detail });
    render(<SolarDetailCard bodyId="699" onClose={vi.fn()} />);
    expect(screen.getByText("正在读取目标档案…")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("土星")).toBeTruthy());
    expect(screen.getByText(/半径 58,232 km/)).toBeTruthy();
    expect(screen.getByText(/已知卫星 146 颗/)).toBeTruthy();
    expect(screen.getByText(/位置可用 · 本地 DE440 星历/)).toBeTruthy();
  });

  it("目录条目标注「暂无实时位置」，不冒充可定位", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: {
      ...detail, id: "pluto", name: "冥王星 Pluto", type: "dwarf",
      day_hours: undefined, year_days: undefined, moons: undefined,
      available: false, position_source: "目录条目，暂无实时位置",
    } as unknown as BodyDetail });
    render(<SolarDetailCard bodyId="pluto" onClose={vi.fn()} />);
    await waitFor(() => expect(screen.getByText("冥王星 Pluto")).toBeTruthy());
    expect(screen.getByText(/矮行星/)).toBeTruthy();
    expect(screen.getByText(/目录条目，暂无实时位置/)).toBeTruthy();
    expect(screen.queryByText(/位置可用/)).toBeNull();
  });

  it("请求失败时提供可恢复的错误；关闭按钮仍可用", async () => {
    vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("offline"));
    const onClose = vi.fn();
    render(<SolarDetailCard bodyId="399" onClose={onClose} />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("读取失败"));
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: detail });
    fireEvent.click(screen.getByRole("button",{name:"重试"}));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    fireEvent.click(screen.getByLabelText("关闭目标详情"));
    expect(onClose).toHaveBeenCalled();
  });
});
