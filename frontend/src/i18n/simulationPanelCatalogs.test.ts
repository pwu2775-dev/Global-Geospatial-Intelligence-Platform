/**
 * 疏散 / 野火 / 地震三个推演面板三语目录的守门测试。
 *
 * 覆盖三件事：
 *  1. 每条的 en / ja 都真的填了（不走运行时回退到中文）；
 *  2. zh 里的 {{占位符}} 在 en / ja 里必须一一对应，避免翻译时漏掉插值；
 *  3. 日文文案不出现简体专用字形（「时间」「选择」「灾」这类只在简体里成立的
 *     写法），日文界面用 時 / 選択 / 災 等新字体。
 *
 * 枚举映射表（危险等级、目的地类别、情景 id、烈度档位）同样要求三语齐全。
 */

import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import {
  CANDIDATE_SAFETY_KEY, CANDIDATE_SAFETY_NOTE_KEY,
  EVACUATION_CATEGORY_KEY, EVACUATION_PANEL_TEXT, HAZARD_SEVERITY_KEY,
} from "./catalogs/evacuationPanelUi";
import {
  WILDFIRE_PANEL_TEXT, WILDFIRE_SCENARIO_NAME, WILDFIRE_SCENARIO_NOTE,
} from "./catalogs/wildfirePanelUi";
import {
  EARTHQUAKE_CATALOG_NAME, EARTHQUAKE_PANEL_TEXT, INTENSITY_LEVEL_KEY,
} from "./catalogs/earthquakePanelUi";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "EVACUATION_PANEL_TEXT", table: EVACUATION_PANEL_TEXT },
  { name: "WILDFIRE_PANEL_TEXT", table: WILDFIRE_PANEL_TEXT },
  { name: "EARTHQUAKE_PANEL_TEXT", table: EARTHQUAKE_PANEL_TEXT },
  { name: "WILDFIRE_SCENARIO_NAME", table: WILDFIRE_SCENARIO_NAME },
  { name: "WILDFIRE_SCENARIO_NOTE", table: WILDFIRE_SCENARIO_NOTE },
  { name: "EARTHQUAKE_CATALOG_NAME", table: EARTHQUAKE_CATALOG_NAME },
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

describe("推演面板三语目录", () => {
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
    const maps: [Record<string, string>, Record<string, Trio>][] = [
      [HAZARD_SEVERITY_KEY, EVACUATION_PANEL_TEXT],
      [EVACUATION_CATEGORY_KEY, EVACUATION_PANEL_TEXT],
      [CANDIDATE_SAFETY_KEY, EVACUATION_PANEL_TEXT],
      [CANDIDATE_SAFETY_NOTE_KEY, EVACUATION_PANEL_TEXT],
      [INTENSITY_LEVEL_KEY as Record<string, string>, EARTHQUAKE_PANEL_TEXT],
    ];
    for (const [map, table] of maps) {
      for (const [enumId, key] of Object.entries(map)) {
        expect(table[key], `${enumId} → ${key}`).toBeDefined();
      }
    }
  });

  it("地震烈度 6~11 度都有译名", () => {
    for (const level of [6, 7, 8, 9, 10, 11]) {
      expect(INTENSITY_LEVEL_KEY[level], String(level)).toBeDefined();
    }
  });
});
