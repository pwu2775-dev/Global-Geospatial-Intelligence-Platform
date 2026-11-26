/** @vitest-environment jsdom */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, cleanup, within } from "@testing-library/react";

vi.mock("../../api/client", () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
// 底图密钥状态按环境变量判断，测试里必须可控，否则结果取决于本机 .env
vi.mock("../../utils/maptilerKeys", () => ({ hasAnyMaptilerKey: vi.fn() }));
import apiClient from "../../api/client";
import LocalDataPanel from "./LocalDataPanel";
import { useLocalDataStore } from "../../store/localDataStore";
import { useRegionExportStore } from "../../store/regionExportStore";
import { hasAnyMaptilerKey } from "../../utils/maptilerKeys";
import type { LocalDataset } from "../../utils/globalClimate/types";
import { useLanguageStore } from "../../i18n";
import { incompleteIds } from "../../i18n/catalog";
import { DATASET_TEXT } from "../../i18n/catalogs/localDatasetText";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const api = apiClient as unknown as { get: any; post: any; delete: any };
const mockHasMaptilerKey = hasAnyMaptilerKey as unknown as { mockReturnValue: (v: boolean) => void };

const ds = (o: Partial<LocalDataset> = {}): LocalDataset => ({
  id: "co2", name: "CO2 月均", group: "climate", kind: "file", key_source: null,
  description: "", source_name: "NOAA GML", source_url: "https://gml.noaa.gov",
  license_note: "公有领域", exists: true, size_bytes: 2048, fetched_at: "2026-09-20T00:00:00Z", records: 800,
  update_available: null, last_checked_at: null, state: "ready", approx_download_mb: 1, ...o,
});

beforeEach(() => {
  api.get.mockReset(); api.post.mockReset(); api.delete.mockReset();
  mockHasMaptilerKey.mockReturnValue(false);
  // 面板里嵌了「按区域下载」区块，它读 regionExportStore；不清会让上一个用例的选区漏进来
  useRegionExportStore.setState({ bbox: null, polygon: null, drawMode: "off" });
  useLocalDataStore.getState().reset();
});
afterEach(() => { cleanup(); useLocalDataStore.getState().reset(); });

const mount = async (list: LocalDataset[]) => {
  api.get.mockResolvedValueOnce({ data: { datasets: list } });
  render(<LocalDataPanel />);
  await screen.findByTestId(`ds-${list[0].id}`);
};

describe("LocalDataPanel", () => {
  it("localizes dataset metadata and search after a language change", async () => {
    for (const [id, fields] of Object.entries(DATASET_TEXT)) {
      expect(incompleteIds(fields), id).toEqual([]);
      expect(Object.values(fields).map((row) => row.en).join(" "), id).not.toMatch(/\p{Script=Han}/u);
    }
    try {
      useLanguageStore.getState().setLanguage("zh-CN");
      await mount([ds()]);
      expect(screen.getByText("CO2 月均")).toBeTruthy();
      act(() => useLanguageStore.getState().setLanguage("en"));
      expect(screen.getByText("Monthly global atmospheric CO₂")).toBeTruthy();
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "atmospheric" } });
      expect(screen.getByTestId("ds-co2")).toBeTruthy();
      act(() => useLanguageStore.getState().setLanguage("ja"));
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "大気中" } });
      expect(screen.getByText("世界の月平均大気中 CO₂")).toBeTruthy();
    } finally {
      act(() => useLanguageStore.setState({ language: "zh-CN", manual: false }));
    }
  });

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

  it("基础数据分组与在线底图分组分开；在线底图没有任何下载/检查/删除按钮", async () => {
    api.get.mockResolvedValueOnce({
      data: {
        datasets: [
          ds({ id: "ne-admin0", name: "国界（Natural Earth 50m）", group: "base", exists: false, state: "absent", size_bytes: null, approx_download_mb: 2.9 }),
          ds({ id: "maptiler-satellite", name: "卫星影像 HD（MapTiler）", group: "online", kind: "online", key_source: "maptiler", exists: false }),
        ],
      },
    });
    const onGoKeys = vi.fn();
    render(<LocalDataPanel onGoKeys={onGoKeys} />);
    await screen.findByTestId("ds-maptiler-satellite");

    expect(screen.getByText("基础数据")).toBeTruthy();
    expect(screen.getByText("在线底图（需密钥）")).toBeTruthy();

    const online = within(screen.getByTestId("ds-maptiler-satellite"));
    expect(online.getByTestId("state-badge").textContent).toBe("在线底图");
    // 关键回归：曾经这里给了一个必然 404 的「下载」按钮
    expect(online.queryByLabelText(/^下载 /)).toBeNull();
    expect(online.queryByLabelText(/^更新 /)).toBeNull();
    expect(online.queryByLabelText(/^删除 /)).toBeNull();
    expect(online.queryByLabelText(/^检查 /)).toBeNull();
    expect(online.getByText(/不存在“整份下载”/)).toBeTruthy();

    fireEvent.click(online.getByLabelText(/打开密钥设置/));
    expect(onGoKeys).toHaveBeenCalledTimes(1);

    // 可下载条目照旧有下载按钮
    expect(within(screen.getByTestId("ds-ne-admin0")).getByLabelText("下载 国界（Natural Earth 50m）")).toBeTruthy();
  });

  it("在线底图的密钥状态随环境变量变化，不拿服务端密钥冒充", async () => {
    await mount([ds({ id: "maptiler-terrain", name: "地形晕渲 HD", group: "online", kind: "online", key_source: "maptiler", exists: false })]);
    expect(within(screen.getByTestId("ds-maptiler-terrain")).getByTestId("key-state").textContent).toBe("密钥未配置");

    mockHasMaptilerKey.mockReturnValue(true);
    api.get.mockResolvedValueOnce({ data: { datasets: [ds({ id: "maptiler-terrain", name: "地形晕渲 HD", group: "online", kind: "online", key_source: "maptiler", exists: false })] } });
    fireEvent.click(screen.getByLabelText("刷新"));
    await waitFor(() => expect(within(screen.getByTestId("ds-maptiler-terrain")).getByTestId("key-state").textContent).toBe("密钥已配置"));
  });

  it("汇总只统计可下载条目，在线底图单列且不计入占用", async () => {
    await mount([
      ds({ id: "a", exists: true, size_bytes: 1048576 }),
      ds({ id: "b", group: "online", kind: "online", key_source: "maptiler", exists: false, size_bytes: null }),
    ]);
    const summary = screen.getByTestId("summary").textContent ?? "";
    expect(summary).toContain("1/1");
    expect(summary).toContain("1.0 MB");
    expect(summary).toContain("在线底图 1");
  });

  it("搜索按名称/来源/描述过滤，并联动汇总与分组显隐", async () => {
    await mount([
      ds({ id: "a", name: "国界", source_name: "Natural Earth" }),
      ds({ id: "b", name: "CO2 月均", source_name: "NOAA GML" }),
    ]);
    fireEvent.change(screen.getByPlaceholderText("搜索数据集名/来源/描述..."), { target: { value: "natural" } });
    expect(screen.getByTestId("ds-a")).toBeTruthy();
    expect(screen.queryByTestId("ds-b")).toBeNull();
    expect(screen.getByTestId("summary").textContent).toContain("1/1");

    fireEvent.change(screen.getByPlaceholderText("搜索数据集名/来源/描述..."), { target: { value: "找不到的东西" } });
    expect(screen.queryByTestId("ds-a")).toBeNull();
    expect(screen.getByTestId("summary").textContent).toContain("0/0");
  });

  it("区域数据：派生条目用「重新生成」而不是「更新」，并如实展示无法判断更新的原因", async () => {
    await mount([ds({
      id: "region-roads-abc123", name: "深圳市 · 路网", group: "region", derived: true,
      data_type: "roads", bbox: [113.7, 22.4, 114.6, 22.9], place: "深圳市",
      exists: true, state: "ready", update_available: null,
      update_reason: "派生数据：Overpass 不提供按区域的变更版本，无法判断本选区是否已变；需要最新数据请用「重新生成」",
    })]);
    expect(screen.getByText("区域数据（按选区生成）")).toBeTruthy();

    const card = within(screen.getByTestId("ds-region-roads-abc123"));
    expect(card.getByLabelText("更新 深圳市 · 路网").textContent).toBe("重新生成");
    expect(card.getByText(/派生数据：Overpass/)).toBeTruthy();
    expect(card.getByText("113.700, 22.400, 114.600, 22.900")).toBeTruthy();
    // 派生数据没有事先可估的体量，不该出现"约 0 MB"这种假数字
    expect(card.queryByText(/约 0 MB/)).toBeNull();
  });

  it("区域路网被降级/分块失败/截断时，卡片如实展示 warning；没有 warning 时不显示", async () => {
    await mount([
      ds({ id: "region-roads-warn", name: "珠三角 · 路网", group: "region", derived: true, data_type: "roads",
        bbox: [112.5, 22.5, 114, 24], exists: true, state: "ready",
        warning: "选区较大，仅包含「主干道路」；2/9 个分块取数失败，对应位置缺路" }),
      ds({ id: "region-roads-ok", name: "小区 · 路网", group: "region", derived: true, data_type: "roads",
        bbox: [113, 23, 113.1, 23.1], exists: true, state: "ready", warning: null }),
    ]);
    expect(within(screen.getByTestId("ds-region-roads-warn")).getByText(/注意：选区较大，仅包含「主干道路」/)).toBeTruthy();
    expect(within(screen.getByTestId("ds-region-roads-ok")).queryByText(/注意：/)).toBeNull();
  });

  it("区域数据未生成时按钮是「生成到本地」，且汇总把它算进可下载条目", async () => {
    await mount([ds({
      id: "region-elevation-xyz", name: "选区 · 高程网格", group: "region", derived: true,
      data_type: "elevation", bbox: [113, 23, 113.5, 23.5], exists: false, state: "absent",
      size_bytes: null, records: null,
    })]);
    const card = within(screen.getByTestId("ds-region-elevation-xyz"));
    expect(card.getByLabelText("下载 选区 · 高程网格").textContent).toBe("生成到本地");
    expect(screen.getByTestId("summary").textContent).toContain("0/1");
  });

  it("区域取数显示的是后端的分阶段说明，而不是一个永远 0% 的字节进度条", async () => {
    await mount([ds({
      id: "region-roads-busy", name: "深圳市 · 路网", group: "region", derived: true,
      data_type: "roads", bbox: [113.7, 22.4, 114.6, 22.9], exists: false, state: "downloading",
      size_bytes: null, records: null,
    })]);
    useLocalDataStore.setState({
      progress: {
        "region-roads-busy": {
          id: "region-roads-busy", state: "downloading", phase: "fetch",
          bytes_done: 0, bytes_total: null, fraction: null,
          message: "正在从 Overpass 取数…", error: null,
        },
      },
    });
    const card = within(screen.getByTestId("ds-region-roads-busy"));
    await waitFor(() => expect(card.getByText("正在从 Overpass 取数…")).toBeTruthy());
    expect(card.queryByRole("progressbar")).toBeNull();
    expect(card.queryByText(/已下载 0 B/)).toBeNull();
  });
});
