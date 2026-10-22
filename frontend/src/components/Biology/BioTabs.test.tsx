// @vitest-environment jsdom

/**
 * 生物面板子页签容器：
 *   · 默认落在「概览」页（数据源入口卡 + 热门分类 + 图层引导），不再是空搜索框。
 *   · 切「分类 GBIF」显示搜索框；「海洋/公民科学」显示对应面板。
 *   · 子面板常驻挂载：GBIF 草稿切走切回不丢（不重挂、不重复请求）。
 *   · 子面板懒挂载：未访问过的 obis/inat 不渲染（不发无谓请求）。
 *   · 概览入口卡点击切换到对应子页；热门分类点击进 GBIF 详情（写 pendingSelection）。
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bioApi = vi.hoisted(() => ({
  fetchBioSuggest: vi.fn(), fetchBioTaxonDetail: vi.fn(), fetchBioChildren: vi.fn(),
  fetchBioRedlist: vi.fn(), fetchBioTaxonMedia: vi.fn(), fetchBioFacets: vi.fn(),
  fetchBioStats: vi.fn(),
}));
vi.mock("../../api/bio", () => bioApi);

const occApi = vi.hoisted(() => ({ fetchGbifSearch: vi.fn() }));
vi.mock("../../api/naturalObservations", () => occApi);

const obisApi = vi.hoisted(() => ({ fetchObisOccurrences: vi.fn() }));
vi.mock("../../api/obis", () => obisApi);

const inatApi = vi.hoisted(() => ({ fetchInatObservations: vi.fn() }));
vi.mock("../../api/inat", () => inatApi);

const wormsApi = vi.hoisted(() => ({ fetchWormsAphia: vi.fn(), fetchWormsMatch: vi.fn() }));
vi.mock("../../api/worms", () => wormsApi);

const mapStore = vi.hoisted(() => ({
  activeLayerIds: new Set<string>(),
  toggleLayer: vi.fn(),
}));
vi.mock("../../store/mapStore", () => ({
  useMapStore: (sel: (s: any) => any) => sel(mapStore),
}));

import BioTabs from "./BioTabs";
import { useBioStore } from "../../store/bioStore";

beforeEach(() => {
  vi.resetAllMocks();
  useBioStore.setState({ selectedTaxon: null, nearbyRequest: null, pendingSelection: null });
  bioApi.fetchBioSuggest.mockResolvedValue({ query: "", suggestions: [], count: 0, fallback: false });
  bioApi.fetchBioTaxonDetail.mockResolvedValue({
    taxon: { key: 1, scientificName: "Panthera tigris", canonicalName: "Panthera tigris", rank: "SPECIES" },
    vernaculars: [],
    attribution: "GBIF",
  });
  bioApi.fetchBioChildren.mockResolvedValue({ taxon_key: 1, children: [], count: 0 });
  bioApi.fetchBioRedlist.mockResolvedValue({ taxon_key: 1, category: null, code: null, scientificName: null });
  bioApi.fetchBioTaxonMedia.mockResolvedValue({ taxon_key: 1, media: [], count: 0 });
  bioApi.fetchBioFacets.mockResolvedValue({ kind: "country", counts: [], sample_count: null });
  bioApi.fetchBioStats.mockResolvedValue({
    counts: {
      gbif_occurrences: { value: 3981794010, status: "ok", label: "GBIF 观测记录", unit: "条" },
      gbif_datasets: { value: 124870, status: "ok", label: "GBIF 数据集", unit: "个" },
      obis_occurrences: { value: 229119254, status: "ok", label: "OBIS 海洋记录", unit: "条" },
      inat_observations: { value: 395510246, status: "ok", label: "iNaturalist 观察", unit: "条" },
      inat_species: { value: 601540, status: "ok", label: "iNaturalist 物种数", unit: "种" },
    },
    taxa: [
      { name: "Animalia", observations: 202631935 },
      { name: "Plantae", observations: 161458266 },
    ],
    attribution: "GBIF / OBIS / iNaturalist",
    note: "记录数反映采样投入，非物种总数。",
  });
  mapStore.activeLayerIds = new Set<string>();
  mapStore.toggleLayer.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("生物面板子页签", () => {
  it("默认落在「概览」页，显示全局统计 KPI 与三个数据源入口卡（不再是空搜索框）", async () => {
    render(<BioTabs />);
    expect(screen.getByText("生物多样性概览")).toBeTruthy();
    // KPI 数字异步加载：GBIF 观测记录 39.8 亿 → "39.82 亿"
    expect(await screen.findByText("39.82 亿")).toBeTruthy();
    // 入口卡用各自独有的 desc 文案断言（避免与顶部 tab 标签「分类 · GBIF」同文本撞车）
    expect(screen.getByText("物种分类树 + IUCN 徽章 + 出现记录分面统计")).toBeTruthy();
    expect(screen.getByText("海洋物种出现记录 + WoRMS 学名验证")).toBeTruthy();
    expect(screen.getByText("社区共识分级观测记录")).toBeTruthy();
    // 默认不挂载 GBIF 搜索框（概览页是首屏，子面板懒挂载）
    expect(screen.queryByLabelText("物种关键词")).toBeNull();
  });

  it("概览入口卡点击「分类 GBIF」切换到搜索页", () => {
    render(<BioTabs />);
    // 三个入口卡都有「进入 ›」，点第一个（GBIF）
    const enterBtns = screen.getAllByText("进入 ›");
    fireEvent.click(enterBtns[0].closest("button") as HTMLElement);
    expect(screen.getByLabelText("物种关键词")).toBeTruthy();
  });

  it("概览热门分类点击 → 切到 GBIF 详情（以 taxon key 打开详情）", () => {
    render(<BioTabs />);
    fireEvent.click(screen.getByTitle(/Panthera tigris/));
    // 已切到 gbif 页并触发了分类详情请求（pendingSelection 被一次性消费后清空）
    expect(screen.getByLabelText("物种关键词")).toBeTruthy();
    expect(bioApi.fetchBioTaxonDetail).toHaveBeenCalledWith(5219416);
  });

  it("概览图层开关切换 density 图层", () => {
    render(<BioTabs />);
    fireEvent.click(screen.getByLabelText("切换 GBIF 观测密度图层"));
    expect(mapStore.toggleLayer).toHaveBeenCalledWith("bio-gbif-density");
  });

  it("切「海洋」子页显示 OBIS 检索框；切「公民科学」显示 iNat 检索框", () => {
    render(<BioTabs />);
    fireEvent.click(screen.getByRole("tab", { name: "海洋 · OBIS" }));
    expect(screen.getByLabelText("海洋物种学名")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "公民科学 · iNat" }));
    expect(screen.getByLabelText("物种学名（iNaturalist）")).toBeTruthy();
  });

  it("GBIF 面板常驻挂载：切走切回草稿不丢", () => {
    render(<BioTabs />);
    fireEvent.click(screen.getByRole("tab", { name: "分类 · GBIF" }));

    const gbifInput = screen.getByLabelText("物种关键词") as HTMLInputElement;
    fireEvent.change(gbifInput, { target: { value: "Panthera" } });

    fireEvent.click(screen.getByRole("tab", { name: "海洋 · OBIS" }));
    fireEvent.click(screen.getByRole("tab", { name: "分类 · GBIF" }));

    const inputAgain = screen.getByLabelText("物种关键词") as HTMLInputElement;
    expect(inputAgain.value).toBe("Panthera");
  });

  it("未访问的子面板不挂载、不发请求；访问后 OBIS/iNat 才渲染", () => {
    render(<BioTabs />);
    // 切到海洋前：OBIS 面板不存在
    expect(screen.queryByLabelText("海洋物种学名")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "海洋 · OBIS" }));
    expect(screen.getByLabelText("海洋物种学名")).toBeTruthy();
    expect(obisApi.fetchObisOccurrences).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: "公民科学 · iNat" }));
    expect(screen.getByLabelText("物种学名（iNaturalist）")).toBeTruthy();
    expect(inatApi.fetchInatObservations).not.toHaveBeenCalled();
  });
});