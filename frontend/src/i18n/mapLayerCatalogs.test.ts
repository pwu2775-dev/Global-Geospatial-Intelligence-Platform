/**
 * 地图图层/分析浮窗三语目录的守门测试（电网、扩展基础设施、交通实时、雨滴流向、
 * 地图交互中枢的测量读数据）。
 *
 * 覆盖四件事：
 *  1. 每条的 en / ja 都真的填了（不走运行时回退到中文）；
 *  2. zh 里的 {{占位符}} 在 en / ja 里必须一一对应，避免翻译时漏掉插值；
 *  3. 日文文案不出现简体专用字形（「时间」「选择」「灾」这类只在简体里成立的写法）；
 *  4. 枚举映射（燃料、敷设方式、介质、类型、用途、中断类型、水体类型、坡度分级、
 *     海拔带）都指向存在的目录键，且覆盖上游数据里出现的全部取值。
 *
 * 日文字形检查复用 simulationPanelCatalogs.test.ts 的同一份清单，口径保持一致。
 */

import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { POWER_FUEL_KEY, POWER_GRID_TEXT } from "./catalogs/powerGridLayerUi";
import {
  INFRA_CAT_KEY, INFRA_EXTRA_TEXT, INFRA_LOC_KEY, INFRA_SUB_KEY, INFRA_TYPE_KEY, INFRA_USE_KEY,
} from "./catalogs/infraExtraLayersUi";
import { DISR_TYPE_KEY, TRANSPORT_LAYERS_TEXT } from "./catalogs/transportLayersUi";
import { MAP_INTERACTIONS_TEXT } from "./catalogs/mapInteractionsUi";
import {
  BAND_LABEL_KEY, RAIN_PATH_TEXT, SLOPE_LABEL_KEY, WATER_KIND_KEY,
} from "./catalogs/rainPathAnalysisUi";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "POWER_GRID_TEXT", table: POWER_GRID_TEXT },
  { name: "INFRA_EXTRA_TEXT", table: INFRA_EXTRA_TEXT },
  { name: "TRANSPORT_LAYERS_TEXT", table: TRANSPORT_LAYERS_TEXT },
  { name: "MAP_INTERACTIONS_TEXT", table: MAP_INTERACTIONS_TEXT },
  { name: "RAIN_PATH_TEXT", table: RAIN_PATH_TEXT },
];

/** 简体专用、日文新字体里不会出现的字（与 simulationPanelCatalogs.test.ts 同口径）。 */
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

describe("地图图层与分析浮窗三语目录", () => {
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

  it("枚举映射都指向存在的目录键", () => {
    const maps: [string, Record<string, string>, Record<string, Trio>][] = [
      ["POWER_FUEL_KEY", POWER_FUEL_KEY, POWER_GRID_TEXT],
      ["INFRA_CAT_KEY", INFRA_CAT_KEY, INFRA_EXTRA_TEXT],
      ["INFRA_LOC_KEY", INFRA_LOC_KEY, INFRA_EXTRA_TEXT],
      ["INFRA_SUB_KEY", INFRA_SUB_KEY, INFRA_EXTRA_TEXT],
      ["INFRA_TYPE_KEY", INFRA_TYPE_KEY, INFRA_EXTRA_TEXT],
      ["INFRA_USE_KEY", INFRA_USE_KEY, INFRA_EXTRA_TEXT],
      ["DISR_TYPE_KEY", DISR_TYPE_KEY, TRANSPORT_LAYERS_TEXT],
      ["WATER_KIND_KEY", WATER_KIND_KEY, RAIN_PATH_TEXT],
      ["SLOPE_LABEL_KEY", SLOPE_LABEL_KEY, RAIN_PATH_TEXT],
      ["BAND_LABEL_KEY", BAND_LABEL_KEY, RAIN_PATH_TEXT],
    ];
    for (const [name, map, table] of maps) {
      for (const [raw, key] of Object.entries(map)) {
        expect(table[key], `${name}: ${raw} → ${key}`).toBeDefined();
      }
    }
  });

  it("坡度分级与海拔带的映射覆盖 utils/rainAnalysis 的全部档位", () => {
    // 顺序与 SLOPE_DEF / BAND_DEF 一致；改上游档位时这里会先红。
    expect(Object.keys(SLOPE_LABEL_KEY)).toEqual(["陡坡", "较陡", "缓坡", "近平地"]);
    expect(Object.keys(BAND_LABEL_KEY)).toEqual([
      "高山（≥ 1000 m）", "山地丘陵（300–1000 m）", "台地低丘（50–300 m）", "平原/河口（< 50 m）",
    ]);
  });

  it("水体类型覆盖 utils/rainAnalysis 的 kindZh 取值（含空串兜底）", () => {
    for (const kind of ["river", "stream", "canal", "lake", "reservoir", "pond", "river_area", ""]) {
      expect(WATER_KIND_KEY[kind], kind || "(empty)").toBeDefined();
    }
  });
});
