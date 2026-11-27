import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { P7_BA_NAMES, P7_POWER_NOTES, p7BaName, p7PowerNote } from "./catalogs/p7Power";
import {
  P7_ENERGY_SERIES, P7_ENERGY_UNITS, p7EnergySeriesName, p7EnergyUnit,
} from "./catalogs/p7Economy";
import { P7_CAMERA_NAMES, p7CameraName } from "./catalogs/p7Cameras";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "P7_BA_NAMES", table: P7_BA_NAMES },
  { name: "P7_POWER_NOTES", table: P7_POWER_NOTES },
  { name: "P7_ENERGY_SERIES", table: P7_ENERGY_SERIES },
  { name: "P7_ENERGY_UNITS", table: P7_ENERGY_UNITS },
  { name: "P7_CAMERA_NAMES", table: P7_CAMERA_NAMES },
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

describe("E1 三语目录", () => {
  for (const { name, table } of TABLES) {
    it(`${name} 三语齐全`, () => {
      expect(incompleteIds(table)).toEqual([]);
    });

    it(`${name} 的英日文案与中文占位符一致`, () => {
      for (const [id, row] of Object.entries(table)) {
        expect(placeholders(row.en), `${id} en`).toEqual(placeholders(row["zh-CN"]));
        expect(placeholders(row.ja), `${id} ja`).toEqual(placeholders(row["zh-CN"]));
      }
    });

    it(`${name} 的日文不使用简体专用字形`, () => {
      for (const [id, row] of Object.entries(table)) {
        expect(row.ja.match(SIMPLIFIED_RE)?.[0] ?? "", `${id}: ${row.ja}`).toBe("");
      }
    });
  }

  it("BA 按代码取译文，未知代码返回 undefined", () => {
    expect(p7BaName("CISO", "en")).toBe("California Independent System Operator (CAISO)");
    expect(p7BaName("ciso", "ja")).toBe("カリフォルニア独立系統運用機関（CAISO）");
    expect(p7BaName("NOPE", "ja")).toBeUndefined();
  });

  it("能源价格按序列 id 和单位取译文", () => {
    expect(p7EnergySeriesName("RWTC", "en")).toBe("WTI Crude Oil Spot Price");
    expect(p7EnergyUnit("美元/桶", "ja")).toBe("米ドル/バレル");
    expect(p7EnergySeriesName("NOPE", "en")).toBeUndefined();
    expect(p7EnergyUnit("USD/barrel", "ja")).toBeUndefined();
  });

  it("直播摄像头按 video_id 取译文", () => {
    expect(p7CameraName("dfVK7ld38Ys", "en")).toBe("Tokyo · Shibuya Crossing");
    expect(p7CameraName("z-jYdOIKcTQ", "ja")).toBe("ニューヨーク・タイムズスクエア");
    expect(p7CameraName("unknown", "en")).toBeUndefined();
  });

  it("后端固定提示按原文查表，未收录时返回 undefined", () => {
    expect(p7PowerNote("UK Carbon Intensity 请求失败", "en")).toBe("UK Carbon Intensity request failed");
    expect(p7PowerNote("未知提示", "ja")).toBeUndefined();
  });
});
