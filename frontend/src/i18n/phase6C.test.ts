import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { P6C_SOLAR_UI } from "./catalogs/p6cSolarUi";
import { P6C_SOLAR_DATA } from "./catalogs/p6cSolarData";
import { P6C_SOLAR_WS } from "./catalogs/p6cSolarWs";
import { P6C_SPACE } from "./catalogs/p6cSpace";
import { P6C_SURVEILLANCE } from "./catalogs/p6cSurveillance";
import { P6C_BROADCAST } from "./catalogs/p6cBroadcast";
import { P6C_MISC } from "./catalogs/p6cMisc";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "p6cSolarUi", table: P6C_SOLAR_UI },
  { name: "p6cSolarData", table: P6C_SOLAR_DATA },
  { name: "p6cSolarWs", table: P6C_SOLAR_WS },
  { name: "p6cSpace", table: P6C_SPACE },
  { name: "p6cSurveillance", table: P6C_SURVEILLANCE },
  { name: "p6cBroadcast", table: P6C_BROADCAST },
  { name: "p6cMisc", table: P6C_MISC },
];

const SIMPLIFIED_ONLY = [
  "这说时间实现经济结构层选择读转边关开见车马报测压际离广应过进远运动击响图场变",
  "权检验导带张弹归录态总愿怀户战术树样欢气汇汉灾电疗发盐积种级纪约红线练终绍",
  "绕绿缓编网罚罗职联胜胁脏脑临舰节范营虑虽补览观规视计订认讨让训议记讲许论设访",
  "证评识译试话详语误请读课调谈资费贸负财责货质贵赛轮软轻载输达迁还违连迟适递邮",
  "乡书买亚产亲仅从仓仪们价众优伪传伤债储儿兰兴养军农冲况冻净减删剂剧劝办务势华",
  "协单卖卫县听员团园围圆圣坏坚严个丰为丽举义乌乐习亿伟侧决历库废庆拥挥损",
  "换据敌显确别从",
].join("");
const SIMPLIFIED_RE = new RegExp(`[${SIMPLIFIED_ONLY}]`);

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
}

describe("phase 6C catalogs", () => {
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
