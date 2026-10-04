/** @vitest-environment jsdom */

/**
 * 监控画面弹窗的**点击路径**回归。
 *
 * 之前只测了弹窗 HTML 的字面内容（FeatureLayers.defs.test.ts），没测"点了按钮之后"
 * ——而崩溃恰恰发生在这一段：popupAfterRender 挂监听 → 写 store → 查看器渲染。
 * 这里把整条链路在 jsdom 里跑通，任何一环抛错都会在这里暴露。
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

import { DEFS } from "./FeatureLayers";
import CameraViewer from "../Surveillance/CameraViewer";
import { useCameraViewerStore } from "../../store/cameraViewerStore";
import { cameraIdFor } from "../../utils/cameraFilter";

const cctv = () => {
  const def = DEFS.find((d) => d.id === "osint-cctv");
  if (!def) throw new Error("缺少 osint-cctv 图层定义");
  return def;
};

const PROPS: {
  kind: string; name: string; source: string; city: string;
  feed_url: string | null; video_id?: string;
} = {
  kind: "snapshot", name: "Salisbury Road near Chatham Road", source: "运输署 香港",
  city: "Yau Tsim Mong",
  feed_url: "https://tdcctv.data.one.gov.hk/T1.jpg",
};
const AT: [number, number] = [114.17, 22.30];

/** 用真实弹窗 HTML 造一个容器并挂上监听器，模拟 sharedPopup 的落地过程。 */
function mountPopup(p = PROPS, at: [number, number] = AT): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = cctv().popup(p, at);
  document.body.appendChild(host);
  cctv().popupAfterRender?.(host, p, at);
  return host;
}

beforeEach(() => {
  useCameraViewerStore.setState({ target: null });
  vi.stubGlobal("fetch", vi.fn(async () => ({
    json: async () => ({ frames: [], native_history: false, native_note: "" }),
  })));
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  useCameraViewerStore.setState({ target: null });
});

describe("监控画面弹窗 → 查看器 点击链路", () => {
  it("点弹窗里的「放大 / 历史」能把相机交给查看器并渲染出浮窗", async () => {
    const host = mountPopup();
    render(<CameraViewer />);
    expect(screen.queryByLabelText("监控画面查看器")).toBeNull();

    host.querySelector<HTMLElement>("[data-cctv-open]")!.click();

    // 键必须与 cameraFilter 的派生一致，否则归档与面板会对不上同一台相机
    await waitFor(() => expect(useCameraViewerStore.getState().target?.cam)
      .toBe(cameraIdFor("snapshot", PROPS.source, PROPS.name, AT[0], AT[1])));

    const dialog = await screen.findByLabelText("监控画面查看器");
    expect(dialog.querySelector("img")?.getAttribute("src")).toContain("/osint/cctv/snapshot?cam=");
  });

  it("直播弹窗的「窗口化播放」同样走通（iframe，不取图）", async () => {
    const host = mountPopup({ ...PROPS, kind: "live", video_id: "abc123XYZ", feed_url: null });
    render(<CameraViewer />);

    host.querySelector<HTMLElement>("[data-cctv-open]")!.click();
    const dialog = await screen.findByLabelText("监控画面查看器");
    expect(dialog.querySelector("iframe")).toBeTruthy();
  });

  it("没有画面地址时不挂监听、也不崩（不渲染按钮）", () => {
    const host = mountPopup({ ...PROPS, feed_url: null });
    expect(host.querySelector("[data-cctv-open]")).toBeNull();
  });
});
