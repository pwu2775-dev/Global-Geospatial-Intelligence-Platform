/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
const flyTo = vi.hoisted(() => vi.fn());
const toggleLayer = vi.hoisted(() => vi.fn());
vi.mock("../../api/client", () => ({ default: { get } }));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: unknown) => unknown) => sel({ flyTo, toggleLayer, activeLayerIds: new Set<string>() }),
}));

import AviationLightningSection from "./AviationLightningSection";

const RESP = {
  airports: [
    { ident: "YSSY", iata: "SYD", name: "Sydney Kingsford Smith", city: "Sydney", country: "AU", lat: -33.9, lon: 151.2, count: 3, nearest_km: 6.2, last_age_s: 40, level: "overhead" },
    { ident: "LBH", iata: "LBH", name: "Palm Beach SPB", city: "Sydney", country: "AU", lat: -33.6, lon: 151.3, count: 1, nearest_km: 20, last_age_s: 100, level: "near" },
  ],
  total: 2, radius_km: 30, minutes: 15, checked: 4349, strikes_in_window: 500, note: "N", attribution: "Blitzortung.org",
  status: { connected: true, listening_since: Date.now() - 3600_000, error: null },
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("AviationLightningSection", () => {
  it("列出受影响机场、分级计数，点击飞到机场并打开闪电图层", async () => {
    get.mockResolvedValue({ data: RESP });
    render(<AviationLightningSection />);
    await waitFor(() => expect(screen.getByText(/YSSY\/SYD/)).toBeTruthy());
    expect(screen.getAllByText("LBH").length).toBeGreaterThan(0);           // ident 与 iata 相同不重复
    expect(screen.queryByText(/LBH\/LBH/)).toBeNull();
    expect(get).toHaveBeenCalledWith("/aviation/lightning-impact", { params: { radius_km: 30, minutes: 15 } });
    fireEvent.click(screen.getByText(/YSSY\/SYD/));
    expect(toggleLayer).toHaveBeenCalledWith("weather-lightning");
    expect(flyTo).toHaveBeenCalledWith(-33.9, 151.2, 9);
  });

  it("接口失败时明确说明不代表没有雷击", async () => {
    get.mockRejectedValue({ response: { status: 502 } });
    render(<AviationLightningSection />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("不表示机场周边没有雷击"));
  });

  it("切换半径会按新半径重新请求", async () => {
    get.mockResolvedValue({ data: RESP });
    render(<AviationLightningSection />);
    await waitFor(() => expect(get).toHaveBeenCalled());
    fireEvent.click(screen.getByText("50 km"));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/aviation/lightning-impact", { params: { radius_km: 50, minutes: 15 } }));
  });
});
