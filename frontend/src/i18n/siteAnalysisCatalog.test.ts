/**
 * 场地分析浮窗三语目录的守门测试（与 mapLayerCatalogs / simulationPanelCatalogs 同口径）。
 *
 *  1. 每条 en / ja 都真的填了，不靠运行时回退中文；
 *  2. zh 的 {{占位符}} 在 en / ja 里一一对应，翻译不漏插值；
 *  3. 日文不使用简体专用字形（時間 / 選択 / 災 这类只在简体里成立的写法）；
 *  4. 模式、坡向方位、CSV 表头、错误映射都指向存在的目录键。
 */

import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import {
  SITE_ANALYSIS_TEXT, SITE_CSV_HEADER_IDS, SITE_CSV_HEADER_TEXT, SITE_DIRECTION_IDS,
  SITE_DIRECTION_TEXT, SITE_ERROR_KEY, SITE_MODE_KEY, SITE_MODE_TEXT,
} from "./catalogs/siteAnalysisUi";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "SITE_ANALYSIS_TEXT", table: SITE_ANALYSIS_TEXT },
  { name: "SITE_MODE_TEXT", table: SITE_MODE_TEXT },
  { name: "SITE_DIRECTION_TEXT", table: SITE_DIRECTION_TEXT },
  { name: "SITE_CSV_HEADER_TEXT", table: SITE_CSV_HEADER_TEXT },
];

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

describe("场地分析三语目录", () => {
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
    for (const [mode, key] of Object.entries(SITE_MODE_KEY)) {
      expect(SITE_MODE_TEXT[key], `${mode} → ${key}`).toBeDefined();
    }
    for (const [message, key] of Object.entries(SITE_ERROR_KEY)) {
      expect(SITE_ANALYSIS_TEXT[key], `${message} → ${key}`).toBeDefined();
    }
  });

  it("坡向方位与 CSV 表头都有译名", () => {
    for (const id of SITE_DIRECTION_IDS) {
      expect(SITE_DIRECTION_TEXT[`dir${id.toUpperCase()}`], id).toBeDefined();
    }
    expect(SITE_DIRECTION_TEXT.flat).toBeDefined();
    expect(SITE_CSV_HEADER_IDS.length).toBe(14);
    for (const id of SITE_CSV_HEADER_IDS) expect(SITE_CSV_HEADER_TEXT[id], id).toBeDefined();
  });
});
