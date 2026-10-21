// @vitest-environment jsdom

/**
 * 「生物」面板（GBIF 分类联想 / 详情 / 子树下钻）的底线：
 *   · 搜索成功 → 显示候选分类；空输入 → 提示「请输入关键词」且不请求上游。
 *   · 上游失败 → 显示错误，**绝不渲染「0 条」或「未匹配到分类」**冒充没有该物种。
 *   · 详情缺失字段（null）→ `—`，`numDescendants = 0` 则照实显示 0。
 *   · 点「查看下级分类」→ children 列表；点 child → 以 child key 重新拉详情（可下钻）。
 *   · 面包屑「返回上级」→ 以父级 key 再次拉详情。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchBioSuggest: vi.fn(),
  fetchBioTaxonDetail: vi.fn(),
  fetchBioChildren: vi.fn(),
}));

vi.mock("../../api/bio", () => api);

const occApi = vi.hoisted(() => ({
  fetchGbifSearch: vi.fn(),
}));

vi.mock("../../api/naturalObservations", () => occApi);

import BiologyPanel from "./BiologyPanel";

const TIGER_KEY = 2435099;
const SUBSPECIES_KEY = 6165353;
const ATTRIBUTION = "GBIF（全球生物多样性信息设施）· CC BY / CC0 数据条款";

const SUGGEST_RESPONSE = {
  query: "Panthera",
  suggestions: [
    {
      key: TIGER_KEY,
      scientificName: "Panthera tigris (Linnaeus, 1758)",
      canonicalName: "Panthera tigris",
      rank: "SPECIES",
      status: "ACCEPTED",
      kingdom: "Animalia",
      phylum: "Chordata",
      class: "Mammalia",
      order: "Carnivora",
      family: "Felidae",
      genus: "Panthera",
      species: "Panthera tigris",
      parentKey: 5219404,
      taxonomicStatus: "ACCEPTED",
      vernacularName: "Tiger",
      higherClassificationMap: null,
    },
    {
      key: 5219404,
      scientificName: "Panthera leo (Linnaeus, 1758)",
      canonicalName: "Panthera leo",
      rank: "SPECIES",
      status: "ACCEPTED",
      kingdom: "Animalia",
      phylum: "Chordata",
      class: "Mammalia",
      order: "Carnivora",
      family: "Felidae",
      genus: "Panthera",
      species: "Panthera leo",
      parentKey: 5219398,
      taxonomicStatus: "ACCEPTED",
      vernacularName: "Lion",
      higherClassificationMap: null,
    },
  ],
  count: 2,
  attribution: ATTRIBUTION,
  note: "分类来自 GBIF backbone，不是权威名录。",
};

const TIGER_DETAIL = {
  taxon: {
    key: TIGER_KEY,
    scientificName: "Panthera tigris (Linnaeus, 1758)",
    canonicalName: "Panthera tigris",
    rank: "SPECIES",
    status: "ACCEPTED",
    kingdom: "Animalia",
    phylum: "Chordata",
    class: "Mammalia",
    order: "Carnivora",
    family: "Felidae",
    genus: "Panthera",
    species: "Panthera tigris",
    parentKey: 5219404,
    taxonomicStatus: "ACCEPTED",
    vernacularName: "Tiger",
    higherClassificationMap: { "1": "Animalia", "44": "Chordata" },
    authorship: "(Linnaeus, 1758)",
    publishedIn: "Systema Naturae",
    numDescendants: 0,
    nameType: "SCIENTIFIC",
  },
  vernaculars: [
    { name: "虎", language: "zh", source: "Wikipedia", preferred: true },
    { name: "Tiger", language: "en", source: "Catalogue of Life", preferred: false },
  ],
  attribution: ATTRIBUTION,
  note: "分类来自 GBIF backbone，不是权威名录。",
};

const SUBSPECIES_DETAIL = {
  taxon: {
    ...TIGER_DETAIL.taxon,
    key: SUBSPECIES_KEY,
    scientificName: "Panthera tigris sumatrae Pocock, 1929",
    canonicalName: "Panthera tigris sumatrae",
    rank: "SUBSPECIES",
    status: "ACCEPTED",
    parentKey: TIGER_KEY,
    authorship: "Pocock, 1929",
    publishedIn: "Ann. Mag. Nat. Hist.",
    numDescendants: 0,
    higherClassificationMap: null,
  },
  vernaculars: [
    { name: "Sumatran tiger", language: "en", source: "Catalogue of Life", preferred: false },
  ],
  attribution: ATTRIBUTION,
  note: "分类来自 GBIF backbone，不是权威名录。",
};

const CHILDREN_RESPONSE = {
  taxon_key: TIGER_KEY,
  children: [
    {
      key: SUBSPECIES_KEY,
      scientificName: "Panthera tigris sumatrae Pocock, 1929",
      canonicalName: "Panthera tigris sumatrae",
      rank: "SUBSPECIES",
      status: "ACCEPTED",
      kingdom: "Animalia",
      phylum: "Chordata",
      class: "Mammalia",
      order: "Carnivora",
      family: "Felidae",
      genus: "Panthera",
      species: "Panthera tigris",
      parentKey: TIGER_KEY,
      taxonomicStatus: "ACCEPTED",
      vernacularName: "Sumatran tiger",
      higherClassificationMap: null,
    },
    {
      key: 6165349,
      scientificName: "Panthera tigris altaica Temminck, 1844",
      canonicalName: "Panthera tigris altaica",
      rank: "SUBSPECIES",
      status: "ACCEPTED",
      kingdom: "Animalia",
      phylum: "Chordata",
      class: "Mammalia",
      order: "Carnivora",
      family: "Felidae",
      genus: "Panthera",
      species: "Panthera tigris",
      parentKey: TIGER_KEY,
      taxonomicStatus: "ACCEPTED",
      vernacularName: "Siberian tiger",
      higherClassificationMap: null,
    },
  ],
  count: 2,
  attribution: ATTRIBUTION,
  note: "分类来自 GBIF backbone，不是权威名录。",
};

/** GBIF 出现记录合成数据：坐标 0 是合法值、count=-1 未精确计数、缺坐标条目。 */
const OCC_RESPONSE = {
  results: [
    {
      key: 101,
      scientificName: "Panthera tigris",
      rank: "SPECIES",
      country: "CN",
      eventDate: "2020-05-01",
      lat: 30.5,
      lon: 114.3,
      basisOfRecord: "HUMAN_OBSERVATION",
    },
    {
      key: 102,
      scientificName: "Panthera tigris",
      rank: "SPECIES",
      country: null,
      eventDate: null,
      lat: null,
      lon: null,
    },
    { key: 0, scientificName: "Panthera tigris", lat: 0.0, lon: 0.0, country: "IN", eventDate: "2019-01-01" }, // 0 坐标合法
  ],
  count: -1, // GBIF 对超大数据集不做精确计数
  endOfRecords: false,
  offset: 0,
  limit: 50,
  attribution: ATTRIBUTION,
  note: "开放观测记录的聚合库，不代表完整分布。",
};

/** 搜索 Panthera → 点第一个候选 → 等详情请求返回。 */
async function selectTiger() {
  render(<BiologyPanel />);
  fireEvent.change(screen.getByLabelText("物种关键词"), { target: { value: "Panthera" } });
  fireEvent.click(screen.getByRole("button", { name: "联想" }));
  const suggestion = await screen.findByRole("button", {
    name: /Panthera tigris \(Linnaeus, 1758\)/,
  });
  fireEvent.click(suggestion);
  await waitFor(() => expect(api.fetchBioTaxonDetail).toHaveBeenCalledWith(TIGER_KEY));
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("分类联想", () => {
  beforeEach(() => {
    api.fetchBioSuggest.mockResolvedValue(SUGGEST_RESPONSE);
  });

  it("输入关键词后点「联想」显示候选分类", async () => {
    render(<BiologyPanel />);
    fireEvent.change(screen.getByLabelText("物种关键词"), { target: { value: "Panthera" } });
    fireEvent.click(screen.getByRole("button", { name: "联想" }));

    await waitFor(() => expect(screen.getByText("Panthera tigris (Linnaeus, 1758)")).toBeTruthy());
    expect(screen.getByText("Panthera leo (Linnaeus, 1758)")).toBeTruthy();
    expect(api.fetchBioSuggest).toHaveBeenCalledWith("Panthera");
  });

  it("空输入提示「请输入关键词」，不请求上游", () => {
    render(<BiologyPanel />);
    fireEvent.click(screen.getByRole("button", { name: "联想" }));

    expect(screen.getByText("请输入关键词")).toBeTruthy();
    expect(api.fetchBioSuggest).not.toHaveBeenCalled();
  });

  it("fallback 时提示候选来自俗名/全文检索回退", async () => {
    api.fetchBioSuggest.mockResolvedValue({ ...SUGGEST_RESPONSE, fallback: true });
    render(<BiologyPanel />);
    fireEvent.change(screen.getByLabelText("物种关键词"), { target: { value: "猫" } });
    fireEvent.click(screen.getByRole("button", { name: "联想" }));

    expect(await screen.findByText(/俗名\/全文检索回退/)).toBeTruthy();
    expect(screen.getByText("Panthera tigris (Linnaeus, 1758)")).toBeTruthy();
  });

  it("上游失败显示错误，不显示「0 条」也不显示「未匹配到分类」", async () => {
    api.fetchBioSuggest.mockRejectedValueOnce({
      response: { data: { error: "GBIF 分类联想不可用：timeout" } },
    });
    render(<BiologyPanel />);
    fireEvent.change(screen.getByLabelText("物种关键词"), { target: { value: "Panthera" } });
    fireEvent.click(screen.getByRole("button", { name: "联想" }));

    await waitFor(() => expect(screen.getByText(/GBIF 分类联想不可用/)).toBeTruthy());
    expect(screen.queryByText(/0 条/)).toBeNull();
    expect(screen.queryByText(/未匹配到分类/)).toBeNull();
  });

  it("suggestions 为空显示「未匹配到分类」，而不是「0 条」", async () => {
    api.fetchBioSuggest.mockResolvedValueOnce({ ...SUGGEST_RESPONSE, suggestions: [], count: 0 });
    render(<BiologyPanel />);
    fireEvent.change(screen.getByLabelText("物种关键词"), { target: { value: "Nope" } });
    fireEvent.click(screen.getByRole("button", { name: "联想" }));

    expect(await screen.findByText("未匹配到分类")).toBeTruthy();
    expect(screen.queryByText(/0 条/)).toBeNull();
  });
});

describe("分类详情", () => {
  beforeEach(() => {
    api.fetchBioSuggest.mockResolvedValue(SUGGEST_RESPONSE);
    api.fetchBioTaxonDetail.mockResolvedValue(TIGER_DETAIL);
  });

  it("点候选后显示学名、分类链与俗名", async () => {
    await selectTiger();

    // 详情标题 + 面包屑 + 候选列表都会出现学名，至少两处说明详情已渲染
    expect((await screen.findAllByText("Panthera tigris (Linnaeus, 1758)")).length).toBeGreaterThanOrEqual(2);
    // 分类链各字段（含 0 之外的真实值）
    expect(screen.getByText("Animalia")).toBeTruthy();
    expect(screen.getByText("Felidae")).toBeTruthy();
    // 俗名（语言）与首选标记
    expect(screen.getByText("虎（zh） · 首选")).toBeTruthy();
    expect(screen.getByText("Tiger（en）")).toBeTruthy();
    // authorship / publishedIn / numDescendants
    expect(screen.getByText(/作者：\(Linnaeus, 1758\)/)).toBeTruthy();
    expect(screen.getByText(/发表：Systema Naturae/)).toBeTruthy();
    expect(screen.getByText(/下级分类数：0/)).toBeTruthy();
  });

  it("缺失字段显示 —，不用 0 冒充", async () => {
    api.fetchBioTaxonDetail.mockResolvedValueOnce({
      taxon: {
        ...TIGER_DETAIL.taxon,
        phylum: null,
        class: null,
        species: null,
        authorship: null,
        publishedIn: null,
        numDescendants: null,
        nameType: null,
        higherClassificationMap: null,
      },
      vernaculars: [],
      attribution: ATTRIBUTION,
    });

    await selectTiger();

    await waitFor(() => expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3));
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.getByText(/未获取到俗名记录/)).toBeTruthy();
  });

  it("「查询出现记录」拉取该分类观测；count=-1 显示未精确计数，无坐标如实标注", async () => {
    occApi.fetchGbifSearch.mockResolvedValueOnce(OCC_RESPONSE);
    await selectTiger();

    fireEvent.click(await screen.findByRole("button", { name: "查询出现记录" }));
    await waitFor(() =>
      expect(occApi.fetchGbifSearch).toHaveBeenCalledWith({ taxon_key: TIGER_KEY, limit: 50 }));

    expect(await screen.findByText(/未精确计数（GBIF）/)).toBeTruthy();  // -1 不改成 0
    expect(screen.getAllByText("Panthera tigris").length).toBeGreaterThan(0);
    expect(screen.getByText("2020-05-01")).toBeTruthy();
    expect(screen.getByText(/无坐标/)).toBeTruthy();                    // 缺坐标不冒充 0,0
    expect(screen.getAllByText(ATTRIBUTION).length).toBeGreaterThanOrEqual(1);
  });

  it("出现记录失败显示错误，不显示「0 条」", async () => {
    occApi.fetchGbifSearch.mockRejectedValueOnce({
      response: { data: { error: "GBIF 出现记录不可用：502" } },
    });
    await selectTiger();

    fireEvent.click(await screen.findByRole("button", { name: "查询出现记录" }));
    expect(await screen.findByText(/GBIF 出现记录不可用/)).toBeTruthy();
    expect(screen.queryByText(/匹配记录：0/)).toBeNull();
  });

  it("出现记录 count=0 与上游失败区分：如实显示「暂无观测记录」", async () => {
    occApi.fetchGbifSearch.mockResolvedValueOnce({
      ...OCC_RESPONSE, results: [], count: 0, endOfRecords: true,
    });
    await selectTiger();

    fireEvent.click(await screen.findByRole("button", { name: "查询出现记录" }));
    expect(await screen.findByText(/暂无观测记录/)).toBeTruthy();
  });
});

describe("分类树下钻", () => {
  beforeEach(() => {
    api.fetchBioSuggest.mockResolvedValue(SUGGEST_RESPONSE);
    api.fetchBioTaxonDetail.mockImplementation((key: number) =>
      Promise.resolve(key === SUBSPECIES_KEY ? SUBSPECIES_DETAIL : TIGER_DETAIL));
    api.fetchBioChildren.mockResolvedValue(CHILDREN_RESPONSE);
  });

  it("查看下级分类 → 点 child 后详情切换并再次以 child key 请求详情", async () => {
    await selectTiger();
    expect(await screen.findByText("虎（zh） · 首选")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "查看下级分类" }));

    expect(await screen.findByText("Panthera tigris sumatrae Pocock, 1929")).toBeTruthy();
    expect(screen.getByText("Panthera tigris altaica Temminck, 1844")).toBeTruthy();
    expect(api.fetchBioChildren).toHaveBeenCalledWith(TIGER_KEY);

    fireEvent.click(screen.getByRole("button", { name: /Panthera tigris sumatrae/ }));

    await waitFor(() => expect(api.fetchBioTaxonDetail).toHaveBeenLastCalledWith(SUBSPECIES_KEY));
    expect(await screen.findByText(/作者：Pocock, 1929/)).toBeTruthy();
    expect(screen.getByText("Sumatran tiger（en）")).toBeTruthy();
    // 已切到亚种详情，不应再显示上一级的「虎（zh）」俗名
    expect(screen.queryByText("虎（zh） · 首选")).toBeNull();
  });

  it("「返回上级」从下钻路径回到父级分类", async () => {
    await selectTiger();
    fireEvent.click(screen.getByRole("button", { name: "查看下级分类" }));
    const child = await screen.findByRole("button", { name: /Panthera tigris sumatrae/ });
    fireEvent.click(child);
    await waitFor(() => expect(api.fetchBioTaxonDetail).toHaveBeenLastCalledWith(SUBSPECIES_KEY));

    fireEvent.click(screen.getByRole("button", { name: /返回上级/ }));

    await waitFor(() => expect(api.fetchBioTaxonDetail).toHaveBeenLastCalledWith(TIGER_KEY));
    expect(await screen.findByText("虎（zh） · 首选")).toBeTruthy();
  });
});
