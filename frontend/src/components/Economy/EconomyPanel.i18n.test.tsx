// @vitest-environment jsdom
/**
 * EconomyPanel 三语渲染守门测试。
 *
 * 只验证「渲染期取词」这条链路：段落标题、Hint、下拉项（全角括号模板）、
 * 后端中文名按 id/代码换三语、国家名走 countryName、数字与量级后缀随语言。
 * 数据全部 mock，不打后端。
 */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLanguageStore } from "../../i18n";
import EconomyPanel from "./EconomyPanel";

vi.mock("../../api/forex", () => ({
  getFxCatalog: vi.fn(async () => ({ currencies: [], providers: [], currency_count: 0 })),
  getFxLatest: vi.fn(async () => ({ base: "USD", provider: "blended", served_at: "", rates: [] })),
  getFxHistory: vi.fn(async () => ({ base: "USD", quote: "CNY", provider: "blended", rates: [] })),
}));

vi.mock("../../api/client", () => {
  const get = vi.fn(async (url: string) => {
    if (url === "/economy/treasury") {
      return { data: {
        rates: [{ name: "Treasury Bills", rate: 4.2345, date: "2026-10-31" }],
        debt: { total: 3.6e13, date: "2026-10-31", change: 1.2e11 },
      } };
    }
    if (url === "/economy/worldbank/indicators") {
      return { data: { indicators: [{ id: "NY.GDP.MKTP.CD", name: "GDP 总量", unit: "美元" }] } };
    }
    if (url === "/economy/worldbank") {
      return { data: {
        name: "GDP 总量", unit: "美元",
        values: [{ country: "美国", code: "USA", year: "2024", value: 2.7e13 }],
      } };
    }
    if (url === "/economy/trade/commodities") {
      return { data: { commodities: [{ code: "27", name: "矿物燃料/石油" }] } };
    }
    if (url === "/economy/nasdaq") {
      return { data: {
        source: "FRED", date: "2026-10-30", value: 20000, previous_date: "2026-10-29",
        change: 100, change_pct: 0.5, history: [{ date: "2026-10-30", value: 20000 }],
      } };
    }
    return { data: {} };
  });
  return { default: { get } };
});

function setLanguage(language: "zh-CN" | "en" | "ja") {
  useLanguageStore.setState({ language, manual: true });
}

afterEach(() => cleanup());

describe("EconomyPanel 三语渲染", () => {
  it("英文：标题、Hint、下拉项、国家名、量级后缀都走英文", async () => {
    setLanguage("en");
    render(<EconomyPanel />);

    // 首帧仍在加载：Hint 走英文
    expect(screen.getAllByText("Loading…").length).toBeGreaterThan(0);
    expect(await screen.findByText("US Treasuries · Treasury Department")).toBeTruthy();
    expect((await screen.findAllByText("No API key required")).length).toBeGreaterThan(0);
    // 后端英文 security_desc 换成本表键
    expect(screen.getByText("Treasury Bills (T-Bills)")).toBeTruthy();
    // 世界银行指标：后端中文名 + 单位换英文，全角括号变半角
    const wbOption = await screen.findByText("GDP (USD)", {}, { timeout: 2000 });
    expect(wbOption.textContent ?? "").not.toContain("（");
    // 贸易商品：后端中文名换英文，模板 HS{{code}} · {{name}}
    const tradeOption = await screen.findByText("HS27 · Mineral fuels / petroleum");
    expect(tradeOption.textContent ?? "").not.toContain("（");
    // 国家名按 ISO3 取三语
    expect(await screen.findByText("United States")).toBeTruthy();
    // 量级后缀与数字随语言
    expect(screen.getByText("27.00 T USD")).toBeTruthy();
  });

  it("日文：标题、下拉项、国家名、量级后缀都用日文字形", async () => {
    setLanguage("ja");
    render(<EconomyPanel />);

    expect(await screen.findByText("アメリカ国債 · 財務省")).toBeTruthy();
    expect((await screen.findAllByText("APIキー不要")).length).toBeGreaterThan(0);
    expect(await screen.findByText("GDP（米ドル）", {}, { timeout: 2000 })).toBeTruthy();
    expect(await screen.findByText("HS27 · 鉱物性燃料／石油")).toBeTruthy();
    expect(await screen.findByText("アメリカ")).toBeTruthy();
    expect(screen.getByText("27.00兆米ドル")).toBeTruthy();
    expect(screen.queryByText("加载中…")).toBeNull();
  });

  it("中文：仍按中文量级与全角括号", async () => {
    setLanguage("zh-CN");
    render(<EconomyPanel />);

    expect(await screen.findByText("美国国债 · 财政部")).toBeTruthy();
    expect((await screen.findAllByText("免密钥")).length).toBeGreaterThan(0);
    expect(await screen.findByText("GDP 总量（美元）", {}, { timeout: 2000 })).toBeTruthy();
    expect(await screen.findByText("HS27 · 矿物燃料/石油")).toBeTruthy();
    expect(screen.getByText("27.00 万亿美元")).toBeTruthy();
    expect(screen.getByText("美国")).toBeTruthy();
  });
});
