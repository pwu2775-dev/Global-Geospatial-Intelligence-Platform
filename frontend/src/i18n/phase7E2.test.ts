import { describe, expect, it } from "vitest";
import { fill, incompleteIds, type Trio } from "./catalog";
import type { Language } from "./types";
import {
  CLIMATE_CHANGE,
  CLIMATE_NOTE,
  CLIMATE_REASON,
  CLIMATE_SOURCE,
  climateChange,
  climateNote,
  climateReason,
  climateSource,
  localizeClimateOverview,
  localizeClimateSeries,
} from "./catalogs/p7Climate";
import {
  MACRO_DESCRIPTION,
  MACRO_NOTE,
  localizeMacroCatalog,
  localizeMacroCompare,
  localizeMacroSeries,
  localizeMacroSnapshot,
  macroDescription,
  macroNote,
} from "./catalogs/p7Macro";
import { BIO_COUNT, bioCountLabel, bioCountUnit, localizeBioStats } from "./catalogs/p7Bio";
import { RECON_NOTE, reconNote } from "./catalogs/p7Recon";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "CLIMATE_CHANGE", table: CLIMATE_CHANGE },
  { name: "CLIMATE_NOTE", table: CLIMATE_NOTE },
  { name: "CLIMATE_REASON", table: CLIMATE_REASON },
  { name: "CLIMATE_SOURCE", table: CLIMATE_SOURCE },
  { name: "MACRO_NOTE", table: MACRO_NOTE },
  { name: "MACRO_DESCRIPTION", table: MACRO_DESCRIPTION },
  { name: "BIO_COUNT", table: BIO_COUNT },
  { name: "RECON_NOTE", table: RECON_NOTE },
];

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

function expectNoChinese(text: string): void {
  expect(text).not.toMatch(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/);
}

function expectNoChineseFor(lang: Language, text: string | null | undefined): void {
  const value = text ?? "";
  if (lang === "en") {
    expectNoChinese(value);
  } else {
    expect(value).not.toMatch(SIMPLIFIED_RE);
  }
}

describe("phase7 E2 catalogs", () => {
  for (const { name, table } of TABLES) {
    it(`${name} 三语齐全`, () => {
      expect(incompleteIds(table)).toEqual([]);
    });

    it(`${name} 的英日文案与中文占位符一致`, () => {
      for (const [id, row] of Object.entries(table)) {
        const zh = placeholders(row["zh-CN"]);
        expect(placeholders(row.en), `${id} en`).toEqual(zh);
        expect(placeholders(row.ja), `${id} ja`).toEqual(zh);
      }
    });

    it(`${name} 的日文不使用简体专用字形`, () => {
      for (const [id, row] of Object.entries(table)) {
        const hit = row.ja.match(SIMPLIFIED_RE);
        expect(hit?.[0] ?? "", `${id}: ${row.ja}`).toBe("");
      }
    });
  }
});

describe("气候结构化字段本地化", () => {
  it("中文保留后端原文", () => {
    expect(climateChange("zh-CN", "monthly10y", { value: 24.2, unit: "ppm", digits: 1 })).toBe("较 10 年前同月 +24.2 ppm");
    expect(climateChange("zh-CN", "annual10y", { value: 0.29, unit: "℃", digits: 2 })).toBe("较 10 年前 +0.29 ℃");
    expect(climateChange("zh-CN", "dailySameDay", { value: 0.8, unit: "℃", digits: 2, baseStart: 1991, baseEnd: 2020 })).toBe("较 1991–2020 同日均值 +0.80 ℃");
    expect(climateChange("zh-CN", "dailySameDay", { value: -1.63, unit: "百万 km²", digits: 2, baseStart: 1981, baseEnd: 2010 })).toBe("较 1981–2010 同日均值 -1.63 百万 km²");
    expect(climateChange("zh-CN", "owidPct", { value: 12.3, digits: 1 })).toBe("较 10 年前 +12.3%");
    expect(climateNote("zh-CN", "staleUpstream", { as_of: "2026-09-15", lag_days: 73 })).toBe("上游数据截至 2026-09-15，已滞后 73 天(数据源停更)，非当前值");
    expect(climateReason("zh-CN", "seaLevelUnavailable")).toBe("尚未找到可直接读取的可靠公开数据文件，暂不提供");
    expect(climateSource("zh-CN", "global-warming.org 聚合")).toBe("global-warming.org 聚合");
  });

  it("英文和日文都不残留中文", () => {
    for (const lang of ["en", "ja"] as Language[]) {
      expectNoChineseFor(lang, climateChange(lang, "monthly10y", { value: 24.2, unit: "ppm", digits: 1 }));
      expectNoChineseFor(lang, climateChange(lang, "annual10y", { value: 0.29, unit: "℃", digits: 2 }));
      expectNoChineseFor(lang, climateChange(lang, "dailySameDay", { value: 0.8, unit: "℃", digits: 2, baseStart: 1991, baseEnd: 2020 }));
      expectNoChineseFor(lang, climateChange(lang, "dailySameDay", { value: -1.63, unit: "百万 km²", digits: 2, baseStart: 1981, baseEnd: 2010 }));
      expectNoChineseFor(lang, climateChange(lang, "owidPct", { value: 12.3, digits: 1 }));
      expectNoChineseFor(lang, climateNote(lang, "staleUpstream", { as_of: "2026-09-15", lag_days: 73 }));
      expectNoChineseFor(lang, climateNote(lang, "noaaTrend"));
      expectNoChineseFor(lang, climateNote(lang, "noaaAverage"));
      expectNoChineseFor(lang, climateNote(lang, "gistempAnomalyAnnual"));
      expectNoChineseFor(lang, climateNote(lang, "gistempAnomalySeries"));
      expectNoChineseFor(lang, climateNote(lang, "secondaryAggregateFull"));
      expectNoChineseFor(lang, climateNote(lang, "secondaryAggregateShort"));
      expectNoChineseFor(lang, climateNote(lang, "owidOverviewEmissions"));
      expectNoChineseFor(lang, climateNote(lang, "owidSeriesWorldRow"));
      expectNoChineseFor(lang, climateNote(lang, "dailySlotAlignment"));
      expectNoChineseFor(lang, climateReason(lang, "seaLevelUnavailable"));
      expectNoChineseFor(lang, climateSource(lang, "global-warming.org 聚合"));
      expectNoChineseFor(lang, climateSource(lang, "Our World in Data"));
    }
  });

  it("有结构化字段时本地化，没有时回退原中文", () => {
    const overview = {
      generated_at: "t",
      indicators: [{
        id: "co2",
        name_zh: "大气 CO₂ 浓度",
        unit: "ppm",
        group: "ghg",
        source_name: "global-warming.org 聚合",
        source_url: "https://example.com",
        fetched_at: null,
        available: true,
        latest_value: 427.2,
        latest_label: "2025-06",
        change_label: "较 10 年前同月 +24.2 ppm",
        change_id: "monthly10y",
        change_params: { value: 24.2, unit: "ppm", digits: 1 },
        note: "使用去季节化 trend 列(已剔除季节循环，便于看长期变化)",
        note_id: "noaaTrend",
        note_params: {},
        spark: [],
      }],
      gaps: [{
        id: "sea_level",
        name: "全球平均海平面上升",
        reason: "尚未找到可直接读取的可靠公开数据文件，暂不提供",
        reason_id: "seaLevelUnavailable",
      }],
    };
    const en = localizeClimateOverview(overview, "en");
    expect(en.indicators[0].change_label).not.toMatch(/[\u4e00-\u9fff]/);
    expect(en.indicators[0].note).not.toMatch(/[\u4e00-\u9fff]/);
    expect(en.indicators[0].source_name).toBe("global-warming.org aggregate");
    expect(en.gaps[0].reason).not.toMatch(/[\u4e00-\u9fff]/);
    expect(localizeClimateOverview(overview, "zh-CN")).toEqual(overview);
    expect(localizeClimateOverview({ ...overview, indicators: [{ ...overview.indicators[0], change_id: undefined, note_id: undefined, source_name: "未知来源" }] }, "en").indicators[0].note)
      .toBe("使用去季节化 trend 列(已剔除季节循环，便于看长期变化)");

    const series = {
      id: "co2",
      kind: "monthly",
      name_zh: "大气 CO₂ 浓度",
      unit: "ppm",
      source_name: "global-warming.org 聚合",
      source_url: "https://example.com",
      fetched_at: null,
      points: [],
      note: "使用去季节化 trend 列(已剔除季节循环，便于看长期变化)",
      note_id: "noaaTrend",
    };
    expect(localizeClimateSeries(series, "ja").note).not.toMatch(SIMPLIFIED_RE);
    expect(localizeClimateSeries(series, "ja").source_name).not.toMatch(SIMPLIFIED_RE);
  });
});

describe("宏观注记本地化", () => {
  it("中文保留后端原文", () => {
    expect(macroNote("zh-CN", "snapshotOk")).toBe("年度数据；各指标发布时间可能不同。");
    expect(macroNote("zh-CN", "snapshotMissing")).toBe("世界银行暂无该期间数据；缺失不代表零。");
    expect(macroNote("zh-CN", "snapshotFailed")).toBe("世界银行请求失败或超时，请稍后重试。");
    expect(macroNote("zh-CN", "compareExact")).toBe("仅比较指定年份，不用其他年份填补缺失；全球为来源汇总值。");
    expect(macroNote("zh-CN", "compareCommon")).toBe("使用所有所选经济体都有有效数据的最新共同年份；全球为来源汇总值。");
    expect(macroNote("zh-CN", "compareFailed")).toBe("部分经济体请求失败或暂无有效数据，无法确定共同报告期；不展示跨年份排名。");
    expect(macroDescription("zh-CN", "gdp")).toBe("国内生产总值，现价美元；未作通胀调整。");
    expect(MACRO_DESCRIPTION.poverty_3usd["zh-CN"]).toContain("2021 PPP、每天 3.00 美元");
    expect(MACRO_DESCRIPTION.gini["zh-CN"]).toContain("异年");
  });

  it("英文和日文都不残留中文", () => {
    for (const lang of ["en", "ja"] as Language[]) {
      for (const id of Object.keys(MACRO_NOTE)) expectNoChineseFor(lang, macroNote(lang, id));
      for (const id of Object.keys(MACRO_DESCRIPTION)) expectNoChineseFor(lang, macroDescription(lang, id));
    }
  });

  it("快照/对比/序列按 note_id 与指标 id 本地化，缺字段回退中文", () => {
    const metric = {
      value: 0,
      period: "2024",
      unit: "USD",
      label: "GDP",
      source: "World Bank WDI",
      status: "ok" as const,
      note: "年度数据；各指标发布时间可能不同。 国内生产总值，现价美元；未作通胀调整。",
      note_id: "snapshotOk",
      description_id: "gdp",
    };
    const snapshot = { country: "CHN", label: "中国", metrics: { gdp: metric }, checked_at: "t" };
    const enSnapshot = localizeMacroSnapshot(snapshot, "en");
    expect(enSnapshot.metrics.gdp.note).not.toMatch(/[\u4e00-\u9fff]/);
    expect(localizeMacroSnapshot(snapshot, "zh-CN")).toEqual(snapshot);
    expect(localizeMacroSnapshot({ ...snapshot, metrics: { gdp: { ...metric, note_id: undefined, description_id: undefined } } }, "en").metrics.gdp.note)
      .toBe(metric.note);

    const compare = {
      indicator: "gdp",
      label: "GDP",
      unit: "USD",
      period: "2024",
      rows: [],
      source: "World Bank WDI",
      note: "仅比较指定年份，不用其他年份填补缺失；全球为来源汇总值。 国内生产总值，现价美元；未作通胀调整。",
      note_id: "compareExact",
      description_id: "gdp",
    };
    expect(localizeMacroCompare(compare, "ja").note).not.toMatch(SIMPLIFIED_RE);

    const series = {
      indicator: "gdp",
      label: "GDP",
      country: "CHN",
      unit: "USD",
      time: [],
      values: [],
      source: "World Bank WDI",
      status: "ok" as const,
      note: metric.note,
      note_id: "snapshotOk",
      description_id: "gdp",
    };
    expect(localizeMacroSeries(series, "en").note).not.toMatch(/[\u4e00-\u9fff]/);

    const catalog = {
      countries: [],
      indicators: [{ id: "gdp", label: "GDP", unit: "USD", description: "国内生产总值，现价美元；未作通胀调整。" }],
    };
    expect(localizeMacroCatalog(catalog, "en").indicators[0].description).not.toMatch(/[\u4e00-\u9fff]/);
  });
});

describe("生物统计与 RECON/Census 文案", () => {
  it("生物 KPI 按 id 查三语，数字仍用当前语言分组", () => {
    expect(bioCountLabel("zh-CN", "gbif_occurrences", "")).toBe("GBIF 观测记录");
    expect(bioCountLabel("zh-CN", "gbif_datasets", "")).toBe("GBIF 数据集");
    expect(bioCountLabel("zh-CN", "obis_occurrences", "")).toBe("OBIS 海洋记录");
    expect(bioCountLabel("zh-CN", "inat_observations", "")).toBe("iNaturalist 观察");
    expect(bioCountLabel("zh-CN", "inat_species", "")).toBe("iNaturalist 物种数");
    expect(bioCountUnit("zh-CN", "obis_occurrences", "")).toBe("条");
    for (const lang of ["en", "ja"] as Language[]) {
      for (const id of Object.keys(BIO_COUNT)) {
        expectNoChineseFor(lang, bioCountLabel(lang, id, ""));
        expectNoChineseFor(lang, bioCountUnit(lang, id, ""));
      }
    }
    expect(bioCountLabel("en", "unknown", "原始标签")).toBe("原始标签");

    const stats = {
      counts: {
        gbif_occurrences: { value: 1234567, status: "ok" as const, label: "GBIF 观测记录", unit: "条" },
        gbif_datasets: { value: null, status: "failed" as const, label: "GBIF 数据集", unit: "个" },
        obis_occurrences: { value: 10, status: "ok" as const, label: "OBIS 海洋记录", unit: "条" },
        inat_observations: { value: 20, status: "ok" as const, label: "iNaturalist 观察", unit: "条" },
        inat_species: { value: 30, status: "ok" as const, label: "iNaturalist 物种数", unit: "种" },
      },
      taxa: [],
    };
    const ja = localizeBioStats(stats, "ja");
    expect(ja.counts.gbif_occurrences.label).not.toMatch(SIMPLIFIED_RE);
    expect(ja.counts.gbif_occurrences.unit).not.toMatch(SIMPLIFIED_RE);
    expect(localizeBioStats(stats, "zh-CN")).toEqual(stats);
  });

  it("KEV 与 Census 提示按 note_id 查表，缺 id 回退中文", () => {
    expect(reconNote("zh-CN", "kev", "")).toContain("KEV 是 CISA 认定「已在实际攻击中被利用」的漏洞");
    expect(reconNote("zh-CN", "censusMissingKey", "")).toContain("未配置 CENSUS_API_KEY");
    expect(reconNote("zh-CN", "censusStatesScope", "")).toContain("仅美国州级");
    expect(reconNote("zh-CN", "censusCountiesScope", "")).toContain("仅该州下辖县");
    for (const lang of ["en", "ja"] as Language[]) {
      for (const id of Object.keys(RECON_NOTE)) expectNoChineseFor(lang, reconNote(lang, id, ""));
    }
    expect(reconNote("en", "missing", "原始说明")).toBe("原始说明");
  });
});

describe("目录插值", () => {
  it("fill 支持结构化参数", () => {
    expect(fill(CLIMATE_NOTE.staleUpstream.en, { as_of: "2026-09-15", lag_days: 73 })).toContain("2026-09-15");
  });
});
