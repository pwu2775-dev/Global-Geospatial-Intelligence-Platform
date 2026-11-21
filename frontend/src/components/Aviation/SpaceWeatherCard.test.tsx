/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
const toggleLayer = vi.hoisted(() => vi.fn());
const openSolarEvent = vi.hoisted(() => vi.fn());
vi.mock("../../api/client", () => ({ default: { get } }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: unknown) => unknown) => sel({ toggleLayer, activeLayerIds: new Set<string>(["space-hf-absorption"]) }),
}));
vi.mock("../../store/solarLinkStore", () => ({ openSolarEvent }));
vi.mock("../MapView/SpaceWeatherImpactLayer", () => ({ HF_LAYER_ID: "space-hf-absorption", KP_LAYER_ID: "space-aurora-kp" }));

import SpaceWeatherCard from "./SpaceWeatherCard";
import { useSpaceWeatherStore } from "../../store/spaceWeatherStore";

afterEach(() => { cleanup(); vi.clearAllMocks(); useSpaceWeatherStore.setState({ scales: null, scalesError: null }); });

describe("SpaceWeatherCard", () => {
  it("显示 R/S/G 等级与影响说明，按钮可开图层、跳太阳系", async () => {
    get.mockResolvedValue({ data: { current: { R: "3", S: "0", G: "4" }, past24h: { R: "3", S: "1", G: "5" }, stamp: "2024-05-10T20:00:00Z" } });
    render(<SpaceWeatherCard />);
    await waitFor(() => expect(screen.getByText("R3 强")).toBeTruthy());
    expect(screen.getByText("G4 严重")).toBeTruthy();
    expect(screen.getByText(/过去 24 小时最高：G5 极端/)).toBeTruthy();
    expect(screen.getByText("短波吸收图层").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByText("极光边界图层"));
    expect(toggleLayer).toHaveBeenCalledWith("space-aurora-kp");
    fireEvent.click(screen.getByText("在太阳系中查看来源"));
    expect(openSolarEvent).toHaveBeenCalled();
  });

  it("等级接口失败时说明不代表没有事件", async () => {
    get.mockRejectedValue(new Error("x"));
    render(<SpaceWeatherCard />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("不表示当前没有空间天气事件"));
  });
});
