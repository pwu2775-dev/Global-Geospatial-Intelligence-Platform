// @vitest-environment jsdom

/**
 * 生物面板子页签容器：
 *   · 默认分类页（GBIF 搜索框）可交互；切「海洋/公民科学」子页显示对应面板。
 *   · 子面板常驻挂载：切走再切回，GBIF 输入的草稿不丢（不重挂、不重复请求）。
 *   · 子面板懒挂载：未访问过的子页不渲染（不发无谓请求）。
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bioApi = vi.hoisted(() => ({
  fetchBioSuggest: vi.fn(), fetchBioTaxonDetail: vi.fn(), fetchBioChildren: vi.fn(),
  fetchBioRedlist: vi.fn(), fetchBioTaxonMedia: vi.fn(), fetchBioFacets: vi.fn(),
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

import BioTabs from "./BioTabs";
import { useBioStore } from "../../store/bioStore";

beforeEach(() => {
  vi.resetAllMocks();
  useBioStore.setState({ selectedTaxon: null, nearbyRequest: null, pendingSelection: null });
  bioApi.fetchBioRedlist.mockResolvedValue({ taxon_key: 1, category: null, code: null, scientificName: null });
  bioApi.fetchBioTaxonMedia.mockResolvedValue({ taxon_key: 1, media: [], count: 0 });
});

afterEach(() => {
  cleanup();
});

describe("生物面板子页签", () => {
  it("默认显示分类（GBIF）搜索框", () => {
    render(<BioTabs />);
    expect(screen.getByLabelText("物种关键词")).toBeTruthy();
    expect(screen.queryByLabelText("海洋物种学名")).toBeNull();
    expect(screen.queryByLabelText("物种学名（iNaturalist）")).toBeNull();
  });

  it("切「海洋」子页显示 OBIS 检索框；切「公民科学」显示 iNat 检索框", () => {
    render(<BioTabs />);

    fireEvent.click(screen.getByRole("tab", { name: "海洋 · OBIS" }));
    expect(screen.getByLabelText("海洋物种学名")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "公民科学 · iNat" }));
    expect(screen.getByLabelText("物种学名（iNaturalist）")).toBeTruthy();
  });

  it("GBIF 面板常驻挂载（display 切换）：切走切回草稿不丢", () => {
    render(<BioTabs />);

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
    // OBIS 面板没有自动检索（只在显式提交时请求）
    expect(obisApi.fetchObisOccurrences).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("tab", { name: "公民科学 · iNat" }));
    expect(screen.getByLabelText("物种学名（iNaturalist）")).toBeTruthy();
    expect(inatApi.fetchInatObservations).not.toHaveBeenCalled();
  });
});
