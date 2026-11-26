import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { P6D_APP_TEXT } from "./catalogs/p6dApp";
import { P6D_BIO_TEXT } from "./catalogs/p6dBio";
import { P6D_BASEMAP_TEXT } from "./catalogs/p6dBasemap";
import { P6D_CESIUM_TEXT } from "./catalogs/p6dCesium";
import { P6D_MOSAIC_TEXT } from "./catalogs/p6dMosaic";
import { P6D_FLIGHT_TEXT, P6D_SIM_FORMAT_TEXT as P6D_FLIGHT_FORMAT_TEXT } from "./catalogs/p6dFlight";
import {
  P6D_SIM_EFFECT_TEXT, P6D_SIM_DENSITY_TEXT, P6D_SIM_SCALE_TEXT,
  P6D_SIM_SEVERITY_TEXT, P6D_SIM_EVAC_TEXT, P6D_SIM_STORE_TEXT,
} from "./catalogs/p6dSim";
import { P6D_SIM_FORMAT_TEXT } from "./catalogs/p6dSimFormat";
import { P6D_SITES_TEXT } from "./catalogs/p6dSites";
import { P6D_ANALYSIS_TEXT } from "./catalogs/p6dAnalysis";
import { P6D_ANALYSIS_FORMAT_TEXT } from "./catalogs/p6dAnalysisFormat";
import { P6D_MISC_TEXT } from "./catalogs/p6dMisc";

const TABLES: { name: string; table: Record<string, Trio> }[] = [
  { name: "p6dApp", table: P6D_APP_TEXT },
  { name: "p6dBio", table: P6D_BIO_TEXT },
  { name: "p6dBasemap", table: P6D_BASEMAP_TEXT },
  { name: "p6dCesium", table: P6D_CESIUM_TEXT },
  { name: "p6dMosaic", table: P6D_MOSAIC_TEXT },
  { name: "p6dFlight", table: P6D_FLIGHT_TEXT },
  { name: "p6dFlightFormat", table: P6D_FLIGHT_FORMAT_TEXT },
  { name: "p6dSimEffect", table: P6D_SIM_EFFECT_TEXT },
  { name: "p6dSimDensity", table: P6D_SIM_DENSITY_TEXT },
  { name: "p6dSimScale", table: P6D_SIM_SCALE_TEXT },
  { name: "p6dSimSeverity", table: P6D_SIM_SEVERITY_TEXT },
  { name: "p6dSimEvac", table: P6D_SIM_EVAC_TEXT },
  { name: "p6dSimStore", table: P6D_SIM_STORE_TEXT },
  { name: "p6dSimFormat", table: P6D_SIM_FORMAT_TEXT },
  { name: "p6dSites", table: P6D_SITES_TEXT },
  { name: "p6dAnalysis", table: P6D_ANALYSIS_TEXT },
  { name: "p6dAnalysisFormat", table: P6D_ANALYSIS_FORMAT_TEXT },
  { name: "p6dMisc", table: P6D_MISC_TEXT },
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

describe("phase 6D catalogs", () => {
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
