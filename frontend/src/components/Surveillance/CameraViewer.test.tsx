/** @vitest-environment jsdom */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

import CameraViewer from "./CameraViewer";
import { useCameraViewerStore, type CameraTarget } from "../../store/cameraViewerStore";

const SNAPSHOT: CameraTarget = {
  cam: "snapshot:0a1b2c3d", kind: "snapshot", name: "测试相机",
  source: "TfL 伦敦", city: "London", lat: 51.5, lon: -0.1,
  feed_url: "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/1.jpg",
};

const LTA: CameraTarget = { ...SNAPSHOT, cam: "snapshot:deadbeef", source: "LTA 新加坡", lat: 1.36, lon: 103.9 };

interface HistoryPayload {
  frames?: unknown[];
  native_history?: boolean;
  native_note?: string;
}

function mockFetch(payload: HistoryPayload = {}) {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string) => {
    calls.push(String(url));
    return { json: async () => ({ frames: [], native_history: false, native_note: "", ...payload }) };
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

beforeEach(() => {
  useCameraViewerStore.setState({ target: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useCameraViewerStore.setState({ target: null });
});

const openWith = (target: CameraTarget) => {
  useCameraViewerStore.setState({ target });
  render(<CameraViewer />);
};

describe("CameraViewer", () => {
  it("没有目标时不渲染任何内容", () => {
    render(<CameraViewer />);
    expect(screen.queryByLabelText("监控画面查看器")).toBeNull();
  });

  it("快照相机经服务端代理取图（这是 CORS 下唯一可行的下载路径）", async () => {
    mockFetch();
    openWith(SNAPSHOT);
    const dialog = await screen.findByLabelText("监控画面查看器");
    const img = dialog.querySelector("img");
    expect(img?.getAttribute("src")).toContain("/osint/cctv/snapshot?cam=snapshot%3A0a1b2c3d");
    expect(img?.getAttribute("src")).toContain(encodeURIComponent(SNAPSHOT.feed_url as string));
  });

  it("下载链接指向同一代理并带 download=1（跨域直链加 download 会被浏览器忽略）", async () => {
    mockFetch();
    openWith(SNAPSHOT);
    const link = await screen.findByLabelText("下载当前画面");
    expect(link.getAttribute("href")).toContain("/osint/cctv/snapshot?");
    expect(link.getAttribute("href")).toContain("download=1");
    expect(link.hasAttribute("download")).toBe(true);
  });

  it("历史列表按来源如实标注，点击可切换到该帧", async () => {
    mockFetch({
      frames: [
        { t: "2026-10-04T02:00:00+00:00", file: "20261004T020000Z.jpg", bytes: 2048, origin: "archive", present: true },
        { t: "2026-09-20T07:00:00+00:00", file: "20260920T070000Z.jpg", bytes: 4096, origin: "upstream", present: true },
      ],
      native_history: false,
      native_note: "上游只保留当前画面、原图被原地覆盖，不提供历史；下列帧均为本平台查看时留存",
    });
    openWith(SNAPSHOT);

    expect(await screen.findByText(/本平台查看时留存/)).toBeTruthy();
    expect(screen.getByText(/本平台存档/)).toBeTruthy();
    expect(screen.getByText(/上游历史/)).toBeTruthy();

    fireEvent.click(screen.getByText(/上游历史/).closest("button") as HTMLElement);
    await waitFor(() => {
      const img = screen.getByLabelText("监控画面查看器").querySelector("img");
      expect(img?.getAttribute("src")).toContain("/osint/cctv/history/frame?cam=");
      expect(img?.getAttribute("src")).toContain("20260920T070000Z.jpg");
    });
  });

  it("没有存档时说明历史如何累积，而不是显示一个空时间轴", async () => {
    mockFetch({ frames: [] });
    openWith(SNAPSHOT);
    expect(await screen.findByText(/每次放大查看或下载都会自动留存一帧/)).toBeTruthy();
  });

  it("仅上游有原生历史时给时刻选择器，且按新加坡时间取图", async () => {
    mockFetch({ frames: [], native_history: true, native_note: "上游提供按时刻回溯（实测可回溯 ≥1 年），可选任意时刻取图" });
    openWith(LTA);

    expect(await screen.findByText(/上游提供按时刻回溯/)).toBeTruthy();
    const input = screen.getByLabelText("选择历史时刻") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "2026-09-20T15:00" } });
    fireEvent.click(screen.getByLabelText("取该时刻画面"));

    await waitFor(() => {
      const img = screen.getByLabelText("监控画面查看器").querySelector("img");
      expect(img?.getAttribute("src")).toContain("/osint/cctv/history/upstream?cam=");
      // 输入的 15:00 是 SGT，转成 UTC 应为 07:00
      expect(decodeURIComponent(img?.getAttribute("src") as string)).toContain("2026-09-20T07:00:00.000Z");
      expect(img?.getAttribute("src")).toContain("lat=1.36");
    });
  });

  it("直播相机走 iframe，不提供下载与历史", async () => {
    mockFetch();
    openWith({ ...SNAPSHOT, cam: "live:11112222", kind: "live", video_id: "abc123XYZ", feed_url: null });
    const dialog = await screen.findByLabelText("监控画面查看器");
    expect(dialog.querySelector("iframe")?.getAttribute("src")).toContain("youtube.com/embed/abc123XYZ");
    expect(screen.queryByLabelText("下载当前画面")).toBeNull();
    expect(screen.getByText(/不提供下载与历史/)).toBeTruthy();
  });

  it("画面加载失败时给出可读原因而不是空白", async () => {
    mockFetch();
    openWith(SNAPSHOT);
    const dialog = await screen.findByLabelText("监控画面查看器");
    fireEvent.error(dialog.querySelector("img") as HTMLElement);
    const alert = await screen.findByRole("alert");
    // 本项目未启用 jest-dom，直接断言 textContent
    expect(alert.textContent).toMatch(/上游不可达或该时刻没有可用影像/);
  });

  it("画面按比例自适配：填满可用区域，而不是停在原始尺寸", async () => {
    mockFetch();
    openWith(SNAPSHOT);
    const img = (await screen.findByLabelText("监控画面查看器")).querySelector("img") as HTMLImageElement;

    // maxWidth/maxHeight 只能限制、不能放大——小尺寸来源（香港运输署 320×240）
    // 在大窗口里会缩成一小块，这正是用户报的"比例/大小没自适配"。
    expect(img.style.width).toBe("100%");
    expect(img.style.height).toBe("100%");
    expect(img.style.objectFit).toBe("contain");
  });

  it("画面加载完成后重新拉取历史，刚留档的那一帧立刻可见", async () => {
    const frame = { t: "2026-10-05T00:45:53Z", file: "20261005T004553Z.jpg", bytes: 1234, origin: "archive", present: true };
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call += 1;
      // 第一次（取图之前）归档里还没有东西；取图后代理已把这一帧写进去
      return { json: async () => ({ frames: call === 1 ? [] : [frame], native_history: false, native_note: "" }) };
    }));

    openWith(SNAPSHOT);
    expect(await screen.findByText(/每次放大查看或下载都会自动留存一帧/)).toBeTruthy();

    fireEvent.load(screen.getByLabelText("监控画面查看器").querySelector("img") as HTMLElement);

    await waitFor(() => expect(screen.getByText(/本平台存档/)).toBeTruthy());
    expect(screen.queryByText(/每次放大查看或下载都会自动留存一帧/)).toBeNull();
    expect(call).toBeGreaterThan(1);
  });
});
