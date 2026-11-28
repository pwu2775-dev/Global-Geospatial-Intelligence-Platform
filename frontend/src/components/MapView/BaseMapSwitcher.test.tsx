/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({
  get: vi.fn(async () => ({ data: { sources: [{ id: "bing_maps", configured: false }, { id: "tianditu", configured: true }] } })),
}));
vi.mock("../../api/client", () => ({ default: { get } }));
vi.mock("../../utils/maptilerKeys", () => ({ hasAnyMaptilerKey: () => false, activeMaptilerKey: () => null }));
vi.mock("../../hooks/useWaybackReleases", () => ({ useWaybackReleases: () => ({ releases: [], loading: false, error: null }) }));

import BaseMapSwitcher from "./BaseMapSwitcher";
import { useMapStore } from "../../store/mapStore";
import { useUIStore } from "../../store/uiStore";

afterEach(() => { cleanup(); useUIStore.setState({ sidebarTab: null }); });

describe("底图列表：缺密钥的底图灰显、不可选，点击提示去「密钥」面板", () => {
  it("没有 MapTiler 密钥 + Bing 未配置：对应底图列出但锁定；点击不切换底层，出现提示并可跳转", async () => {
    useMapStore.setState({ activeBasemapId: "protomaps-dark" });
    const { container } = render(<BaseMapSwitcher />);
    await act(async () => { await Promise.resolve(); });

    const locked = Array.from(container.querySelectorAll("[data-locked]")).map((e) => e.getAttribute("data-basemap-id"));
    expect(locked).toEqual(expect.arrayContaining(["carto-dark", "maptiler-satellite", "maptiler-terrain", "bing-satellite"]));
    expect(locked).not.toContain("tianditu-satellite");   // 服务端已配置：不锁
    expect(locked).not.toContain("protomaps-dark");

    const bingCard = container.querySelector('[data-basemap-id="bing-satellite"][data-locked]')!;
    const btn = bingCard.querySelector("button")!;
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(btn);
    expect(useMapStore.getState().activeBasemapId).toBe("protomaps-dark");   // 没有切过去
    expect(bingCard.textContent).toContain("需在「密钥」面板填写 BING_MAPS_API_KEY 后才能使用");

    fireEvent.click(screen.getAllByRole("button", { name: "前往「密钥」填写" }).find((b) => bingCard.contains(b))!);
    expect(useUIStore.getState().sidebarTab).toBe("keys");
  });
});
