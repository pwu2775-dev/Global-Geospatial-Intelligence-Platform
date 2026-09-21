/** @vitest-environment jsdom */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";

vi.mock("../../api/client", () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
import apiClient from "../../api/client";
import LocalDataPanel from "./LocalDataPanel";
import { useLocalDataStore } from "../../store/localDataStore";
import type { LocalDataset } from "../../utils/globalClimate/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = apiClient as unknown as { get: any; post: any; delete: any };

const ds = (o: Partial<LocalDataset> = {}): LocalDataset => ({
  id: "co2", name: "CO2 月均", group: "climate", description: "", source_name: "NOAA GML", source_url: "https://gml.noaa.gov",
  license_note: "公有领域", exists: true, size_bytes: 2048, fetched_at: "2026-09-20T00:00:00Z", records: 800,
  update_available: null, last_checked_at: null, state: "ready", approx_download_mb: 1, ...o,
});

beforeEach(() => {
  api.get.mockReset(); api.post.mockReset(); api.delete.mockReset();
  useLocalDataStore.getState().reset();
});
afterEach(() => { cleanup(); useLocalDataStore.getState().reset(); });

const mount = async (list: LocalDataset[]) => {
  api.get.mockResolvedValueOnce({ data: { datasets: list } });
  render(<LocalDataPanel />);
  await screen.findByTestId(`ds-${list[0].id}`);
};

describe("LocalDataPanel", () => {
  it("update_available 三态渲染各不相同，null 不显示为最新", async () => {
    await mount([
      ds({ id: "a", update_available: true }),
      ds({ id: "b", update_available: false }),
      ds({ id: "c", update_available: null }),
    ]);
    expect(within(screen.getByTestId("ds-a")).getByTestId("upd-true").textContent).toBe("有可用更新");
    expect(within(screen.getByTestId("ds-b")).getByTestId("upd-false").textContent).toBe("已是最新");
    const c = within(screen.getByTestId("ds-c"));
    expect(c.getByTestId("upd-null").textContent).toBe("未检查");
    expect(c.queryByText("已是最新")).toBeNull();
  });

  it("下载中显示进度条与百分比，fraction 为 null 时显示已下载字节", async () => {
    await mount([ds({ id: "a", exists: false, state: "downloading" }), ds({ id: "b", exists: false, state: "downloading" })]);
    useLocalDataStore.setState({
      progress: {
        a: { id: "a", state: "downloading", phase: "download", bytes_done: 5 * 1048576, bytes_total: 10 * 1048576, fraction: 0.5, message: null, error: null },
        b: { id: "b", state: "downloading", phase: "download", bytes_done: 3 * 1048576, bytes_total: null, fraction: null, message: null, error: null },
      },
    });
    await waitFor(() => expect(within(screen.getByTestId("ds-a")).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50"));
    expect(within(screen.getByTestId("ds-b")).getByText(/已下载 3\.0 MB/)).toBeTruthy();
    expect(within(screen.getByTestId("ds-a")).getByLabelText("下载 CO2 月均").hasAttribute("disabled")).toBe(true);
  });

  it("构建阶段显示正在构建索引", async () => {
    await mount([ds({ exists: false, state: "building" })]);
    expect(screen.getByText(/正在构建索引/)).toBeTruthy();
  });

  it("接口失败展示后端 detail", async () => {
    api.get.mockRejectedValueOnce({ response: { data: { detail: "后端炸了" } } });
    render(<LocalDataPanel />);
    expect((await screen.findByRole("alert")).textContent).toBe("后端炸了");
  });

  it("删除需要二次确认，取消不调用接口", async () => {
    await mount([ds()]);
    fireEvent.click(screen.getByLabelText("删除 CO2 月均"));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("取消删除"));
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("删除 CO2 月均"));
    api.delete.mockResolvedValueOnce({ data: ds({ exists: false, state: "absent", size_bytes: null }) });
    fireEvent.click(screen.getByLabelText("确认删除 CO2 月均"));
    await waitFor(() => expect(api.delete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(screen.getByTestId("ds-co2")).getByTestId("state-badge").textContent).toBe("未下载"));
  });

  it("顶部汇总与分组标题", async () => {
    await mount([ds({ id: "ibtracs", group: "typhoon", name: "IBTrACS", exists: false, state: "absent", approx_download_mb: 144, size_bytes: null }), ds({ id: "x", size_bytes: 1048576 })]);
    expect(screen.getByTestId("summary").textContent).toContain("1/2");
    expect(screen.getByTestId("summary").textContent).toContain("1.0 MB");
    expect(screen.getByText("台风")).toBeTruthy();
    expect(screen.getByText(/约 144 MB/, { selector: "div" })).toBeTruthy();
  });
});
