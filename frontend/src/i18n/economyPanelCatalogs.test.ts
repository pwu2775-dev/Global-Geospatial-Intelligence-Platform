/**
 * 经济面板三语目录（economyPanelUi.ts）的守门测试。
 *
 * 覆盖：
 *  1. 每条 en / ja 都真的填了（不靠运行时回退到中文）；
 *  2. zh 的 {{占位符}} 在 en / ja 一一对应；
 *  3. 日文不出现简体专用字形；
 *  4. 各枚举映射（券种、FRED 分组/指标、EIA 指标、世界银行指标、HS 商品、单位）
 *     都指向存在的目录键；
 *  5. 国家名走 countryNames.countryName，UN Comtrade 的 M49 代码能解析成三语；
 *  6. 单位翻译对未知单位原样透传。
 */

import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import {
  ECONOMY_PANEL_TEXT, EIA_NAME_KEY, FRED_GROUP_KEY, FRED_NAME_KEY, M49_TO_ISO3,
  TREASURY_NAME_KEY, TRADE_COMMODITY_KEY, UNIT_KEY, unitKind, unitText, WB_INDICATOR_KEY,
  tradeCountryName,
} from "./catalogs/economyPanelUi";
import { countryName } from "./catalogs/countryNames";

/** 简体专用、日文新字体里不会出现的字。 */
const SIMPLIFIED_ONLY = [
  "这说时间实现经济结构层选择读写转边关开见车马报测压际离广应过进远运动击响图场变",
  "权检验导带张弹归录态总愿怀户战术树样欢气汇汉灾电疗发盐积种简级纪约红线练终绍",
  "绕绿缓编网罚罗职联胜胁脏脑临舰节范营虑虽补览观规视计订认讨让训议记讲许论设访",
  "证评识译试话详语误请读课调谈资费贸负财责货质贵赛轮软轻载输达迁还违连迟适递邮",
  "乡书买亚产亲仅从仓仪们价众优伪传伤债储儿兰兴养军农冲况冻净减删剂剧劝办务势华",
  "协单卖卫县号听员团园围圆圣坏坚严个丰为丽举义乌乐习亿伟体侧决历库废庆拥挥损",
  "换据敌显确别从",
].join("");
const SIMPLIFIED_RE = new RegExp(`[${SIMPLIFIED_ONLY}]`);

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
}

describe("经济面板三语目录", () => {
  it("三语齐全", () => {
    expect(incompleteIds(ECONOMY_PANEL_TEXT)).toEqual([]);
  });

  it("英日文案与中文占位符一致", () => {
    for (const [id, row] of Object.entries(ECONOMY_PANEL_TEXT)) {
      const zh = placeholders(row["zh-CN"]);
      expect(placeholders(row.en), `${id} en`).toEqual(zh);
      expect(placeholders(row.ja), `${id} ja`).toEqual(zh);
    }
  });

  it("日文不使用简体专用字形", () => {
    for (const [id, row] of Object.entries(ECONOMY_PANEL_TEXT)) {
      const hit = row.ja.match(SIMPLIFIED_RE);
      expect(hit?.[0] ?? "", `${id}: ${row.ja}`).toBe("");
    }
  });

  it("组件文案不再出现全角括号拼接（由 indicatorWithUnit 承担）", () => {
    const tpl = ECONOMY_PANEL_TEXT.indicatorWithUnit;
    expect(tpl["zh-CN"]).toContain("{{name}}");
    expect(tpl["zh-CN"]).toContain("{{unit}}");
    expect(tpl.en).not.toMatch(/[（）]/);
    expect(tpl.ja).toContain("{{name}}");
    // 量级模板三语都带 value / scale / unit 占位符
    const scale = ECONOMY_PANEL_TEXT.scaledValue;
    for (const lang of ["zh-CN", "en", "ja"] as const) {
      expect(scale[lang]).toContain("{{value}}");
      expect(scale[lang]).toContain("{{scale}}");
      expect(scale[lang]).toContain("{{unit}}");
    }
  });

  it("枚举映射都指向存在的目录键", () => {
    const maps: [string, Record<string, string>][] = [
      ["TREASURY_NAME_KEY", TREASURY_NAME_KEY],
      ["FRED_GROUP_KEY", FRED_GROUP_KEY],
      ["FRED_NAME_KEY", FRED_NAME_KEY],
      ["EIA_NAME_KEY", EIA_NAME_KEY],
      ["WB_INDICATOR_KEY", WB_INDICATOR_KEY],
      ["TRADE_COMMODITY_KEY", TRADE_COMMODITY_KEY],
      ["UNIT_KEY", UNIT_KEY],
    ];
    for (const [name, map] of maps) {
      for (const [from, key] of Object.entries(map)) {
        expect(ECONOMY_PANEL_TEXT[key], `${name}: ${from} → ${key}`).toBeDefined();
      }
    }
  });

  it("FRED 22 项、EIA 3 项、世界银行 17 项、HS 11 类都覆盖", () => {
    expect(Object.keys(FRED_NAME_KEY)).toHaveLength(22);
    expect(Object.keys(EIA_NAME_KEY)).toHaveLength(3);
    expect(Object.keys(WB_INDICATOR_KEY)).toHaveLength(17);
    expect(Object.keys(TRADE_COMMODITY_KEY)).toHaveLength(11);
  });

  it("UN Comtrade 的 M49 代码能解析成三语国家名", () => {
    for (const [m49, iso3] of Object.entries(M49_TO_ISO3)) {
      for (const lang of ["zh-CN", "en", "ja"] as const) {
        expect(tradeCountryName(m49, lang), `${m49} ${lang}`).toBe(countryName(iso3, lang));
        expect(tradeCountryName(Number(m49), lang), `${m49} ${lang}`).toBeTruthy();
      }
    }
  });

  it("世界银行 ISO3 国家码与未知代码分别走目录与回退", () => {
    expect(countryName("USA", "en")).toBe("United States");
    expect(countryName("JPN", "ja")).toBe("日本");
    expect(countryName("ZZZ", "en")).toBeUndefined();
    expect(tradeCountryName("ZZZ", "en")).toBeUndefined();
    expect(tradeCountryName(null, "en")).toBeUndefined();
  });

  it("单位翻译与量级语义", () => {
    expect(unitText("美元", "en")).toBe("USD");
    expect(unitText("百万吨公里", "ja")).toBe("百万トンキロ");
    expect(unitText("自定义单位", "en")).toBe("自定义单位");
    expect(unitKind("%")).toBe("percent");
    expect(unitKind("指数")).toBe("index");
    expect(unitKind("十亿美元")).toBe("usd");
    expect(unitKind("人")).toBe("plain");
  });

  it("目录里没有空串", () => {
    for (const [id, row] of Object.entries(ECONOMY_PANEL_TEXT) as [string, Trio][]) {
      for (const lang of ["zh-CN", "en", "ja"] as const) {
        expect(row[lang].trim(), `${id} ${lang}`).not.toBe("");
      }
    }
  });
});
