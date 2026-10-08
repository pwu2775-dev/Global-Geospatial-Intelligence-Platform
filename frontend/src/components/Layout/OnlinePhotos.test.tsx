/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationPhotos, OnlinePhotoWindow } from "./OnlinePhotos";
import { usePhotoWindowStore } from "../../store/photoWindowStore";
import { fetchPhotoGallery, fetchPhotoInfo, downloadPhoto } from "../../api/photos";

vi.mock("../../api/photos", () => ({ fetchPhotoGallery: vi.fn(), fetchPhotoInfo: vi.fn(), downloadPhoto: vi.fn(), photoUrl: (title: string) => `/photos/image?title=${encodeURIComponent(title)}` }));
const photos = ["A", "B"].map(name => ({ title: name+".jpg", label: name+" view", author: "Alice", license: "CC BY 4.0", license_url: "https://creativecommons.org/licenses/by/4.0/", date: "2020-01-01", description: "City", source_url: "https://commons.wikimedia.org/wiki/File:"+name+".jpg", coordinates: [114, 22], distance_km: 1 }));
const data = { photos, places: [{ id: "Q1", name: "Nearby place", distance_km: 1 }], warnings: [], radius_km: 5, group: "nearby", source: "OsmAnd / Wikimedia Commons" };
beforeEach(() => {
  usePhotoWindowStore.setState({ location: null });
  vi.mocked(fetchPhotoGallery).mockReset().mockResolvedValue(data);
  vi.mocked(fetchPhotoInfo).mockReset().mockResolvedValue({ author: "Alice", license: "CC BY 4.0", date: "2020", description: "City" } as any);
  vi.mocked(downloadPhoto).mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("location online photos", () => {
  it("未展开不请求照片，展开后显示可浏览的图库", async () => {
    render(<LocationPhotos lat={22} lon={114} />);
    expect(fetchPhotoGallery).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "在线照片" }));
    expect(await screen.findByRole("button", { name: "查看照片：A view" })).not.toBeNull();
    expect(fetchPhotoGallery).toHaveBeenCalledTimes(1);
  });
  it("图片浮窗复用现有窗口并在侧栏关闭后保留原地点", async () => {
    const sidebar = render(<LocationPhotos lat={22} lon={114} />);
    render(<OnlinePhotoWindow />);
    fireEvent.click(screen.getByRole("button", { name: "在线照片" }));
    await screen.findByRole("button", { name: "查看照片：A view" });
    fireEvent.click(screen.getByRole("button", { name: "独立窗口浏览" }));
    expect(screen.getByRole("dialog", { name: "在线照片独立窗口" })).not.toBeNull();
    sidebar.unmount();
    expect(screen.getByRole("dialog", { name: "在线照片独立窗口" })).not.toBeNull();
    expect(usePhotoWindowStore.getState().location).toMatchObject({ lat: 22, lon: 114 });
    fireEvent.click(screen.getByRole("button", { name: "下一张照片" }));
    expect(screen.getByRole("img", { name: "B view" })).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "下载原图" }));
    await waitFor(() => expect(downloadPhoto).toHaveBeenCalledWith("B.jpg", expect.any(AbortSignal)));
  });
  it("故障显示重试，不伪装为空列表", async () => {
    vi.mocked(fetchPhotoGallery).mockRejectedValueOnce(new Error("offline"));
    render(<LocationPhotos lat={22} lon={114} />);
    fireEvent.click(screen.getByRole("button", { name: "在线照片" }));
    expect(await screen.findByText("在线照片暂不可用，请重试")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "重试在线照片" }));
    expect(await screen.findByRole("button", { name: "查看照片：A view" })).not.toBeNull();
  });
  it("关闭在线照片区中止正在进行的查询", async () => {
    vi.mocked(fetchPhotoGallery).mockImplementation(() => new Promise(() => {}));
    render(<LocationPhotos lat={22} lon={114} />);
    fireEvent.click(screen.getByRole("button", { name: "在线照片" }));
    await waitFor(() => expect(fetchPhotoGallery).toHaveBeenCalled());
    const signal = vi.mocked(fetchPhotoGallery).mock.calls[0][4];
    fireEvent.click(screen.getByRole("button", { name: "在线照片" }));
    expect(signal?.aborted).toBe(true);
  });
});
