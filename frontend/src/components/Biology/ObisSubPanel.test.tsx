// @vitest-environment jsdom

/**
 * OBIS 子面板（海洋出现记录 + WoRMS 辅助）的底线：
 *   · 检索成功 → 显示结果与精确总数；空输入不请求上游。
 *   · 上游失败/零命中 → 如实显示，**绝不渲染「0 条」**冒充没有记录。
 *   · 缺失字段 → `—`；无坐标显「无坐标」；0,0 是合法坐标照常显示。
 *   · WoRMS 展开卡：accepted → 「接受名」；unaccepted → 异名原因 +现行有效学名；
 *     查询不到的 AphiaID 如实提示（不是故障文案）。
 *   · OBIS 质量提示 flags 原样展示（不修正、不隐藏）。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const obisApi = vi.hoisted(() => ({ fetchObisOccurrences: vi.fn() }));
vi.mock("../../api/obis", () => obisApi);

const wormsApi = vi.hoisted(() => ({ fetchWormsAphia: vi.fn(), fetchWormsMatch: vi.fn() }));
vi.mock("../../api/worms", () => wormsApi);

import ObisSubPanel from "./ObisSubPanel";

const OBIS_RESPONSE = {
  offset: 0,
  limit: 20,
  count: 522646,
  results: [
    {
      id: "occ-1",
      scientific_name: "Thunnus albacares",
      original_scientific_name: "Thunnus albacares",
      aphia_id: 127027,
      lat: 0.0,           // 0 是合法坐标
      lon: 0.0,
      event_date: "2000-07-12T12:00:00Z",
      year: "2000",
      basis_of_record: "HumanObservation",
      water_body: "Indian",
      locality: null,
      country: "South Africa",
      institution_code: "MCM",
      flags: ["NO_DEPTH", "ON_LAND"],
    },
    {
      id: "occ-2",
      scientific_name: "Thunnus thynnus",
      original_scientific_name: null,
      aphia_id: null,     // 缺 AphiaID → WoRMS 按钮禁用
      lat: null,
      lon: null,
      event_date: null,
      year: null,
      basis_of_record: null,
      water_body: null,
      locality: null,
      country: null,
      institution_code: null,
      flags: null,
    },
  ],
  attribution: "OBIS（海洋生物多样性信息系统）· WoRMS 学名后端",
};

const WORMS_ACCEPTED = {
  aphia_id: 127027,
  record: {
    aphia_id: 127027,
    url: "https://www.marinespecies.org/aphia.php?p=taxdetails&id=127027",
    scientific_name: "Thunnus albacares",
    authority: "(Bonnaterre, 1788)",
    status: "accepted",
    unaccept_reason: null,
    rank: "Species",
    valid_aphia_id: 127027,
    valid_name: "Thunnus albacares",
    valid_authority: "(Bonnaterre, 1788)",
    kingdom: "Animalia", phylum: "Chordata", class: "Teleostei",
    order: "Scombriformes", family: "Scombridae", genus: "Thunnus",
    is_marine: 1, is_brackish: 1, is_freshwater: 0, is_terrestrial: 0, is_extinct: null,
    match_type: null,
  },
  attribution: "WoRMS（世界海洋物种名录）",
};

const WORMS_UNACCEPTED = {
  aphia_id: 999000,
  record: {
    ...WORMS_ACCEPTED.record,
    aphia_id: 999000,
    scientific_name: "Old Name",
    status: "unaccepted",
    unaccept_reason: "junior homonym",
    valid_aphia_id: 127027,
    valid_name: "Thunnus albacares",
  },
};

function search(overrides?: Partial<Record<string, unknown>>) {
  const input = screen.getByLabelText("海洋物种学名");
  fireEvent.change(input, { target: { value: "Thunnus" } });
  fireEvent.submit(input.closest("form")!);
  return waitFor(() => expect(obisApi.fetchObisOccurrences).toHaveBeenCalled(), overrides);
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("OBIS 子面板", () => {
  it("按学名检索：参数正确、显示精确总数与行内容", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    render(<ObisSubPanel />);

    await search();
    expect(obisApi.fetchObisOccurrences).toHaveBeenCalledWith(
      { scientificname: "Thunnus", limit: 20, offset: 0 });
    expect(await screen.findByText(/匹配记录：522,646/)).toBeTruthy();
    expect(screen.getAllByText(/Thunnus albacares/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Indian/).length).toBeGreaterThan(0);
  });

  it("空输入不发起请求", async () => {
    render(<ObisSubPanel />);
    const submit = screen.getByRole("button", { name: "检索" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(obisApi.fetchObisOccurrences).not.toHaveBeenCalled();
  });

  it("缺失现场如实：无坐标显「无坐标」，缺 AphiaID 禁用 WoRMS 按钮", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    render(<ObisSubPanel />);
    await search();

    const rows = await screen.findAllByText(/无坐标/);
    expect(rows.length).toBe(1);                       // occ-2 无坐标；occ-1 有合法 0,0
    expect(await screen.findByText("0.0000, 0.0000")).toBeTruthy(); // 0,0 照常显示
    const chips = await screen.findAllByRole("button", { name: "WoRMS" });
    expect((chips[1] as HTMLButtonElement).disabled).toBe(true);
  });

  it("OBIS 质量提示 flags 原样展示", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    render(<ObisSubPanel />);
    await search();
    expect(await screen.findByText("NO_DEPTH · ON_LAND")).toBeTruthy();
  });

  it("WoRMS 展开卡：accepted 显「接受名」", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    wormsApi.fetchWormsAphia.mockResolvedValue(WORMS_ACCEPTED);
    render(<ObisSubPanel />);
    await search();

    fireEvent.click((await screen.findAllByRole("button", { name: "WoRMS" }))[0]);
    expect(await screen.findByText("接受名")).toBeTruthy();
    expect(wormsApi.fetchWormsAphia).toHaveBeenCalledWith(127027);
    expect(screen.getAllByText(/WoRMS 页面/).length).toBeGreaterThan(0);
  });

  it("WoRMS 展开卡：unaccepted 显异名原因 + 现行有效学名", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    wormsApi.fetchWormsAphia.mockResolvedValue(WORMS_UNACCEPTED);
    render(<ObisSubPanel />);
    await search();

    fireEvent.click((await screen.findAllByRole("button", { name: "WoRMS" }))[0]);
    expect(await screen.findByText("未接受（异名）")).toBeTruthy();
    expect(screen.getByText(/异名原因：junior homonym/)).toBeTruthy();
    expect(screen.getByText(/现行有效学名：/)).toBeTruthy();
    expect(screen.getAllByText(/Thunnus albacares/).length).toBeGreaterThan(1);
  });

  it("WoRMS 无该记录：如实提示，不算故障", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    wormsApi.fetchWormsAphia.mockResolvedValue({ aphia_id: 127027, record: null });
    render(<ObisSubPanel />);
    await search();

    fireEvent.click((await screen.findAllByRole("button", { name: "WoRMS" }))[0]);
    expect(await screen.findByText(/WoRMS 无 AphiaID 127027 的记录/)).toBeTruthy();
  });

  it("WoRMS 查询失败显示错误，不拖垮列表", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValue(OBIS_RESPONSE);
    wormsApi.fetchWormsAphia.mockRejectedValueOnce({
      response: { data: { error: "WoRMS 记录不可用：502" } },
    });
    render(<ObisSubPanel />);
    await search();

    fireEvent.click((await screen.findAllByRole("button", { name: "WoRMS" }))[0]);
    expect(await screen.findByText(/WoRMS 记录不可用/)).toBeTruthy();
  });

  it("检索失败显示错误，绝不渲染「0 条」", async () => {
    obisApi.fetchObisOccurrences.mockRejectedValueOnce({
      response: { data: { error: "OBIS 出现记录不可用：502" } },
    });
    render(<ObisSubPanel />);
    await search();

    expect(await screen.findByText(/OBIS 出现记录不可用/)).toBeTruthy();
    expect(screen.queryByText(/匹配记录/)).toBeNull();
  });

  it("零命中如实说明（海洋名录不含陆生全域）", async () => {
    obisApi.fetchObisOccurrences.mockResolvedValueOnce({
      offset: 0, limit: 20, count: 0, results: [], attribution: "OBIS",
    });
    render(<ObisSubPanel />);
    await search();

    expect(await screen.findByText(/上游确认该检索零命中/)).toBeTruthy();
  });
});
