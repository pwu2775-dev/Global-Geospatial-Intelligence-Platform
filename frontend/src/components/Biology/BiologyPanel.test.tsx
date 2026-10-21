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
  fetchBioRedlist: vi.fn(),
  fetchBioTaxonMedia: vi.fn(),
  fetchBioFacets: vi.fn(),
}));

vi.mock("../../api/bio", () => api);

const occApi = vi.hoisted(() => ({
  fetchGbifSearch: vi.fn(),
}));

vi.mock("../../api/naturalObservations", () => occApi);

import BiologyPanel from "./BiologyPanel";
import { useBioStore } from "../../store/bioStore";
import { useMapStore } from "../../store/mapStore";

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
  // bioStore 是模块级共享状态：用例间重置，避免「上次选中的分类」串场
  useBioStore.setState({ selectedTaxon: null, nearbyRequest: null, pendingSelection: null });
  // 红名录 / 图片默认「无记录」（非 0 冒充）；个别用例自行 mockResolvedValue 覆盖
  api.fetchBioRedlist.mockResolvedValue({
    taxon_key: TIGER_KEY, category: null, code: null, scientificName: null,
  });
  api.fetchBioTaxonMedia.mockResolvedValue({
    taxon_key: TIGER_KEY, media: [], count: 0,
  });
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

// ── 深挖一批：IUCN 红名录 / 物种图片 / 分布分面 / 落图联动 ────────────────────

const REDLIST_VU = {
  taxon_key: TIGER_KEY, category: "VULNERABLE", code: "VU",
  scientificName: "Panthera tigris",
  attribution: ATTRIBUTION, note: "经 GBIF 中转官方红名录。",
};

const MEDIA_ITEM_BASE = {
  title: null, description: null, identifier: null, references: null,
  license: null, credit: null, creator: null, publisher: null, created: null, source: null,
};

const FACET_COUNTRY = {
  taxon_key: TIGER_KEY, facet: "country", facet_limit: 10,
  counts: [{ name: "US", count: 11763 }, { name: "AR", count: 3416 }],
  sample_count: -1, // 分母样本未精确计数
  attribution: ATTRIBUTION, note: "分面反映采样强度。",
};

const FACET_MONTH = {
  ...FACET_COUNTRY, facet: "month",
  counts: [{ name: "3", count: 2546 }], sample_count: 31837,
};

describe("详情深挖（红名录 / 图片 / 分面 / 落图）", () => {
  beforeEach(() => {
    api.fetchBioSuggest.mockResolvedValue(SUGGEST_RESPONSE);
    api.fetchBioTaxonDetail.mockResolvedValue(TIGER_DETAIL);
  });

  it("IUCN 受威胁等级徽章（VU）渲染在详情卡", async () => {
    api.fetchBioRedlist.mockResolvedValue(REDLIST_VU);
    await selectTiger();
    expect(await screen.findByText("IUCN 易危（VU）")).toBeTruthy();
  });

  it("无评级显示「未收录」，不冒充「无危」", async () => {
    await selectTiger();
    expect(await screen.findByText(/IUCN 评级：未收录/)).toBeTruthy();
    expect(screen.queryByText(/IUCN 无危（LC）/)).toBeNull();
  });

  it("红名录失败显示错误，不拖垮详情卡其它内容", async () => {
    api.fetchBioRedlist.mockRejectedValueOnce({
      response: { data: { error: "GBIF 红色名录等级不可用：502" } },
    });
    await selectTiger();
    expect(await screen.findByText(/红色名录等级不可用/)).toBeTruthy();
    expect(screen.getByText(/作者：\(Linnaeus, 1758\)/)).toBeTruthy();
  });

  it("物种图片渲染并逐条许可/署名；发布方未标注许可时如实提示", async () => {
    api.fetchBioTaxonMedia.mockResolvedValue({
      taxon_key: TIGER_KEY,
      media: [
        { ...MEDIA_ITEM_BASE, title: "specimen", identifier: "https://img.example/a.png",
          references: "https://doi.org/10.1/abc", license: "CC BY 4.0", creator: "Smith, J." },
        { ...MEDIA_ITEM_BASE, identifier: "https://img.example/b.png" }, // license 缺失
      ],
      count: 2, attribution: ATTRIBUTION,
    });
    await selectTiger();

    const imgs = await screen.findAllByRole("img");
    expect(imgs.length).toBe(2);
    expect(screen.getByText("来源页")).toBeTruthy();
    expect(screen.getByText(/许可：CC BY 4\.0 · Smith, J\./)).toBeTruthy();
    expect(screen.getByText(/许可：发布方未标注/)).toBeTruthy();
  });

  it("无图片记录如实说明，不渲染空图框", async () => {
    await selectTiger();
    expect(await screen.findByText(/暂无图片记录/)).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("分布统计：国家 Top10 分面 + 样本命名/偏差披露", async () => {
    api.fetchBioFacets.mockResolvedValue(FACET_COUNTRY);
    await selectTiger();

    fireEvent.click(screen.getByRole("button", { name: "国家 Top10" }));
    await waitFor(() => expect(api.fetchBioFacets).toHaveBeenCalledWith(TIGER_KEY, "country", 10));

    expect(await screen.findByText("US")).toBeTruthy();
    expect(screen.getByText(/11,?763/)).toBeTruthy();                       // 记录数照常显示
    expect(screen.getByText(/分母样本未精确计数（GBIF）/)).toBeTruthy();    // sample_count=-1 原样披露
    expect(screen.getByText(/分面反映采样强度/)).toBeTruthy();              // 偏差口径不带「个体数量」
  });

  it("月份分面显示中文月名且样本计数如实", async () => {
    api.fetchBioFacets.mockResolvedValue(FACET_MONTH);
    await selectTiger();

    fireEvent.click(screen.getByRole("button", { name: "按月份" }));
    expect(await screen.findByText("3月")).toBeTruthy();
    expect(screen.getByText(/31,?837/)).toBeTruthy();
    expect(screen.queryByText(/未精确计数/)).toBeNull(); // 这回有精确分母
  });

  it("分面失败显示错误，不显示「0 条」", async () => {
    api.fetchBioFacets.mockRejectedValueOnce({
      response: { data: { error: "GBIF 分面统计不可用：502" } },
    });
    await selectTiger();

    fireEvent.click(screen.getByRole("button", { name: "按年份" }));
    expect(await screen.findByText(/分面统计不可用/)).toBeTruthy();
    // 「0 条」口径过宽（会误中「前 20 条」提示）——直接断言分面条目不存在
    expect(screen.queryByText("US")).toBeNull();
    expect(screen.queryByText(/条记录参与统计/)).toBeNull();
  });

  it("出现记录点击定位：有坐标行 flyTo（0,0 合法也飞），无坐标行不可点", async () => {
    occApi.fetchGbifSearch.mockResolvedValueOnce(OCC_RESPONSE);
    await selectTiger();

    fireEvent.click(await screen.findByRole("button", { name: "查询出现记录" }));
    await waitFor(() => expect(screen.getByText(/未精确计数（GBIF）/)).toBeTruthy());

    // 三行里 2 行有坐标（含合法 0,0），缺坐标行只显示「无坐标」
    const rows = screen.getAllByTitle("点击在地图定位该记录");
    expect(rows.length).toBe(2);
    fireEvent.click(rows[0]);
    expect(useMapStore.getState().flyTarget).toMatchObject({ lat: 30.5, lon: 114.3, zoom: 10 });
  });

  it("选中分类同步 bioStore（供 GBIF 密度瓦片图层参数化）", async () => {
    expect(useBioStore.getState().selectedTaxon).toBeNull();
    await selectTiger();
    expect(useBioStore.getState().selectedTaxon?.key).toBe(TIGER_KEY);
  });

  it("首屏快捷入口：一键打开预置分类（不必先联想搜索）", async () => {
    render(<BiologyPanel />);

    // 首屏即有快捷入口且不发起详情请求
    expect(await screen.findByRole("button", { name: "虎" })).toBeTruthy();
    expect(api.fetchBioTaxonDetail).not.toHaveBeenCalled();

    // 选中预置分类后快捷入口收起，直接走详情链路
    fireEvent.click(screen.getByRole("button", { name: "虎" }));
    await waitFor(() => expect(api.fetchBioTaxonDetail).toHaveBeenCalledWith(5219416));
    expect(await screen.findByText(/规范名/)).toBeTruthy();
    expect(useBioStore.getState().selectedTaxon?.key).toBe(5219416);
  });
});
