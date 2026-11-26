import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { P6A_CESIUM_CONTROLS } from "./catalogs/p6aCesiumControls";
import { P6A_LAYOUT } from "./catalogs/p6aLayout";
import { P6A_COMMON } from "./catalogs/p6aCommon";
import { P6A_MAP_POPUPS } from "./catalogs/p6aMapPopups";
import { P6A_MAP_LAYERS } from "./catalogs/p6aMapLayers";
import { P6A_MAP_SMALL } from "./catalogs/p6aMapSmall";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "p6aCesiumControls", table: P6A_CESIUM_CONTROLS },
  { name: "p6aLayout", table: P6A_LAYOUT },
  { name: "p6aCommon", table: P6A_COMMON },
  { name: "p6aMapPopups", table: P6A_MAP_POPUPS },
  { name: "p6aMapLayers", table: P6A_MAP_LAYERS },
  { name: "p6aMapSmall", table: P6A_MAP_SMALL },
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

describe("phase 6A catalogs", () => {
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
