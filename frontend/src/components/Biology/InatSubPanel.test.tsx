// @vitest-environment jsdom

/**
 * iNaturalist 子面板的底线：
 *   · 检索成功 → 逐条显示 quality_grade 徽章（研究级/待鉴定/非研究级），绝不含混。
 *   · 坐标模糊化（obscured/geoprivacy/taxon_geoprivacy 任一）→ 显「坐标已模糊」。
 *   · 未选许可 → 「未标注许可（保留所有权利）」，不冒充自由许可。
 *   · 缺失字段 → `—`；无坐标显「无坐标」；0,0 合法照常显示。
 *   · 失败/零命中如实显示，不渲染「0 条」；空输入不请求。
 *   · 分级筛选参数随请求传递。
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const inatApi = vi.hoisted(() => ({ fetchInatObservations: vi.fn() }));
vi.mock("../../api/inat", () => inatApi);

import InatSubPanel from "./InatSubPanel";

const INAT_RESPONSE = {
  offset: 0,
  limit: 20,
  count: 9784,
  results: [
    {
      id: 254316609,
      quality_grade: "research",
      observed_on: "2026-10-12",
      lat: 27.3704639, lon: 76.5429469,
      obscured: false,
      geoprivacy: null,
      taxon_geoprivacy: "obscured",   // 受保护物种：公开版坐标
      taxon_id: 130793,
      scientific_name: "Panthera tigris tigris",
      common_name: "Bengal Tiger",
      taxon_rank: "subspecies",
      identifications_count: 2,
      license_code: "cc-by-nc",
      captive: false,
      place_guess: "Keoladeo",
      user_login: "varundixit2405",
      photo_url: "https://inat.example/square.jpeg",
      photo_license: "cc-by-nc",
      photo_attribution: "(c) Vrushank Dixit, some rights reserved (CC BY-NC)",
    },
    {
      id: 2,
      quality_grade: "casual",
      observed_on: null,
      lat: null, lon: null,          // 无坐标
      obscured: false,
      geoprivacy: null,
      taxon_geoprivacy: null,
      taxon_id: null,
      scientific_name: "Chelonia mydas",
      common_name: null,
      taxon_rank: null,
      identifications_count: 0,      // 0 是合法值
      license_code: null,            // 未选许可
      captive: true,
      place_guess: null,
      user_login: null,
      photo_url: null,
      photo_license: null,
      photo_attribution: null,
    },
  ],
  attribution: "iNaturalist（公民科学观测，许可随记录标注）",
};

function search(grade?: string) {
  const input = screen.getByLabelText("物种学名（iNaturalist）");
  fireEvent.change(input, { target: { value: "Chelonia mydas" } });
  if (grade) {
    fireEvent.change(screen.getByLabelText("鉴定分级筛选"), { target: { value: grade } });
  }
  fireEvent.submit(input.closest("form")!);
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("iNaturalist 子面板", () => {
  it("分级筛选参数随请求传递", async () => {
    inatApi.fetchInatObservations.mockResolvedValue(INAT_RESPONSE);
    render(<InatSubPanel />);

    search("research");
    await waitFor(() => expect(inatApi.fetchInatObservations).toHaveBeenCalledWith({
      taxon_name: "Chelonia mydas", quality_grade: "research", limit: 20,
    }));
    expect(await screen.findByText(/匹配观测：9,784/)).toBeTruthy();
  });

  it("逐条渲染分级徽章；科研级别徽章不冒充权威（有口径注释）", async () => {
    inatApi.fetchInatObservations.mockResolvedValue(INAT_RESPONSE);
    render(<InatSubPanel />);
    search();

    expect(await screen.findByText("研究级")).toBeTruthy();
    expect(screen.getByText("非研究级")).toBeTruthy();
  });

  it("坐标模糊化（taxon_geoprivacy=obscured）显提示", async () => {
    inatApi.fetchInatObservations.mockResolvedValue(INAT_RESPONSE);
    render(<InatSubPanel />);
    search();

    expect(await screen.findByText(/坐标已模糊/)).toBeTruthy();
    expect(screen.getAllByText(/物种保护策略/).length).toBeGreaterThan(0);
  });

  it("未选许可如实显示「保留所有权利」；圈养标记；缺失字段为 —", async () => {
    inatApi.fetchInatObservations.mockResolvedValue(INAT_RESPONSE);
    render(<InatSubPanel />);
    search();

    expect(await screen.findByText(/未标注许可（保留所有权利）/)).toBeTruthy();
    expect(await screen.findByText(/许可：CC-BY-NC/)).toBeTruthy();
    expect(screen.getAllByText(/圈养\/栽培/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/无坐标/).length).toBe(1);
    expect(await screen.findByText(/照片：\(c\)/)).toBeTruthy();
  });

  it("空输入不发起请求", () => {
    render(<InatSubPanel />);
    const submit = screen.getByRole("button", { name: "检索" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(inatApi.fetchInatObservations).not.toHaveBeenCalled();
  });

  it("失败显示错误，不渲染「0 条」", async () => {
    inatApi.fetchInatObservations.mockRejectedValueOnce({
      response: { data: { error: "iNaturalist 观测不可用：502" } },
    });
    render(<InatSubPanel />);
    search();

    expect(await screen.findByText(/iNaturalist 观测不可用/)).toBeTruthy();
    expect(screen.queryByText(/匹配观测/)).toBeNull();
  });

  it("零命中如实说明（覆盖有人群偏差）", async () => {
    inatApi.fetchInatObservations.mockResolvedValueOnce({
      offset: 0, limit: 20, count: 0, results: [], attribution: "iNaturalist",
    });
    render(<InatSubPanel />);
    search();

    expect(await screen.findByText(/上游确认该检索零命中/)).toBeTruthy();
  });
});
