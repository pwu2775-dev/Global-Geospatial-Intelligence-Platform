/**
 * 「能源」面板两块子页三语目录（powerSectionsUi）的守门测试。
 *
 * 覆盖四件事：
 *  1. 每条的 en / ja 都真的填了（运行时不回退到中文）；
 *  2. zh 里的 {{占位符}} 在 en / ja 里一一对应，避免翻译时漏掉插值；
 *  3. 日文文案不出现简体专用字形（时 / 间 / 换 / 统 这类写法），日语用新字体；
 *  4. NASA POWER 与 Global Solar Atlas 的每个字段 id 都有兜底译名——后端没给
 *     label 时界面不会掉回英文原始参数名。
 */

import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import {
  NASA_POWER_FIELD_IDS, RENEWABLE_RESOURCE_SECTION_UI, SOLAR_ATLAS_FIELD_IDS, WORLD_ENERGY_SECTION_UI,
} from "./catalogs/powerSectionsUi";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "WORLD_ENERGY_SECTION_UI", table: WORLD_ENERGY_SECTION_UI },
  { name: "RENEWABLE_RESOURCE_SECTION_UI", table: RENEWABLE_RESOURCE_SECTION_UI },
];

/** 简体专用、日文新字体里不会出现的字（用于拦截「日文里混进简体字形」）。 */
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

describe("能源面板三语目录", () => {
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

  it("NASA POWER 每个字段都有兜底译名", () => {
    for (const key of NASA_POWER_FIELD_IDS) {
      expect(RENEWABLE_RESOURCE_SECTION_UI[`nasaField_${key}`], key).toBeDefined();
    }
  });

  it("Global Solar Atlas 每个字段都有兜底译名", () => {
    for (const key of SOLAR_ATLAS_FIELD_IDS) {
      expect(RENEWABLE_RESOURCE_SECTION_UI[`solarField_${key}`], key).toBeDefined();
    }
  });

  it("两块子页的骨架文案与错误/空态键都在", () => {
    const worldKeys = [
      "sectionTitle", "sectionNote", "eiaSourceHeading", "owidSourceHeading", "wbSourceHeading",
      "licenseFootnote", "eiaCountryAria", "activityProduction", "activityConsumption", "loading",
      "dataUnavailable", "worldEnergyRequestFailed", "eiaFetchFailed", "recentYear",
      "primaryEnergySeriesTitle", "primaryEnergyLabel", "frequencyAnnual", "owidCountryAria",
      "owidListUnavailable", "owidUpstreamUnavailable", "owidSeriesRequestFailed",
      "owidCompareRequestFailed", "owidNoRecord", "colYear", "colPrimaryEnergy", "colRenewableShare",
      "noYearlyRecords", "compareTitle", "compareYearAria", "noCompareRecords", "compareNoValueNote",
      "wbIndicatorRenewableElectricity", "wbIndicatorEnergyPerCapita",
      "wbIndicatorRenewablesFinalEnergy", "wbRequestFailed", "wbNoRecords", "wbMeta",
    ];
    for (const key of worldKeys) expect(WORLD_ENERGY_SECTION_UI[key], key).toBeDefined();

    const renewableKeys = [
      "sectionTitle", "sectionNote", "latitude", "longitude", "query", "querying",
      "invalidLatLon", "latLonRange", "serviceUnavailable", "bothSourcesUnavailable",
      "powerError", "solarAtlasError", "noNumbersPolicy", "nasaHeading", "solarHeading",
      "nasaUnavailable", "solarUnavailable", "upstreamNoData", "modelValueFootnote",
      "siteElevation", "climatePeriod", "validPeriod", "updated", "sourceTag",
    ];
    for (const key of renewableKeys) expect(RENEWABLE_RESOURCE_SECTION_UI[key], key).toBeDefined();
  });
});
