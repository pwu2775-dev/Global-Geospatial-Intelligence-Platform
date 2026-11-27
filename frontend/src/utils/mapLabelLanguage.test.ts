import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "../i18n/catalog";
import { buildAppearanceConfig, parseAppearanceConfig, DEFAULTS, EXTRA_DEFAULTS } from "../store/appearanceStore";
import { MAP_LABEL_OPTION_KEYS, P8_MAP_LABELS } from "../i18n/catalogs/p8MapLabels";
import {
  applyMapLabelLanguage, labelExpression, overlayLabelExpression,
  resolveLabelLanguage, type LabelLanguage, type LabelMapLike,
} from "./mapLabelLanguage";

type Layer = { id: string; type?: string; layout?: Record<string, unknown> };

function fakeMap(layers: Layer[]) {
  const calls: { id: string; value: unknown }[] = [];
  const style = { layers };
  const map: LabelMapLike & { calls: typeof calls; style: typeof style } = {
    calls, style,
    getStyle: () => style,
    setLayoutProperty: (id, name, value) => {
      if (name !== "text-field") return;
      calls.push({ id, value });
      const layer = layers.find((l) => l.id === id);
      if (layer) layer.layout = { ...(layer.layout ?? {}), "text-field": value };
    },
  };
  return map;
}

const placeOriginal = ["coalesce", ["get", "name:en"], ["get", "name"]];
const templateOriginal = "{name:en} · {ref}";

function sampleLayers(): Layer[] {
  return [
    { id: "place", type: "symbol", layout: { "text-field": placeOriginal } },
    { id: "template", type: "symbol", layout: { "text-field": templateOriginal } },
    { id: "road-ref", type: "symbol", layout: { "text-field": ["get", "ref"] } },
    { id: "address", type: "symbol", layout: { "text-field": ["get", "addr_housenumber"] } },
    { id: "water-line", type: "line", layout: { "text-field": ["get", "name"] } },
    { id: "ggip-admin0-label", type: "symbol", layout: { "text-field": ["get", "name_zh"] } },
  ];
}

describe("地图标注语言解析", () => {
  it("ui 跟随界面语言，其余设置原样返回", () => {
    expect(resolveLabelLanguage("ui", "ja")).toBe("ja");
    expect(resolveLabelLanguage("ui", "en")).toBe("en");
    expect(resolveLabelLanguage("local", "zh-CN")).toBe("local");
    expect(resolveLabelLanguage("zh-CN", "en")).toBe("zh-CN");
    expect(resolveLabelLanguage("en", "ja")).toBe("en");
  });

  it("表达式按目标字段 → 英文/拉丁 → name 回退，local 取原名", () => {
    expect(labelExpression("local")).toEqual(["get", "name"]);
    expect(labelExpression("zh-CN")).toEqual([
      "coalesce", ["get", "name:zh-Hans"], ["get", "name:zh"], ["get", "name:en"], ["get", "name"],
    ]);
    expect(labelExpression("en")).toEqual([
      "coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"],
    ]);
    expect(labelExpression("ja")).toEqual([
      "coalesce", ["get", "name:ja"], ["get", "name:en"], ["get", "name"],
    ]);
  });

  it("叠加图层表达式每种语言都有回退链且含对应字段", () => {
    const want: [LabelLanguage, string][] = [
      ["zh-CN", "name_zh"], ["en", "name_en"], ["ja", "name_ja"], ["local", "name"],
    ];
    for (const [lang, field] of want) {
      const expr = JSON.stringify(overlayLabelExpression(lang));
      expect(expr).toContain(`"${field}"`);
      expect(expr).toContain('"coalesce"');
    }
  });
});

describe("applyMapLabelLanguage", () => {
  it("只替换引用地名字段的 symbol 图层", () => {
    const layers = sampleLayers();
    const map = fakeMap(layers);
    applyMapLabelLanguage(map, "en");
    expect(layers[0].layout?.["text-field"]).toEqual(labelExpression("en"));
    expect(layers[1].layout?.["text-field"]).toEqual(labelExpression("en"));
    expect(layers[2].layout?.["text-field"]).toEqual(["get", "ref"]);
    expect(layers[3].layout?.["text-field"]).toEqual(["get", "addr_housenumber"]);
    expect(layers[4].layout?.["text-field"]).toEqual(["get", "name"]);
    expect(layers[5].layout?.["text-field"]).toEqual(["get", "name_zh"]);
    expect(map.calls.map((c) => c.id).sort()).toEqual(["place", "template"]);
  });

  it("local 统一显示瓦片里的当地名称 name（不还原样式原值，原样式多为英文）", () => {
    const layers = sampleLayers();
    const map = fakeMap(layers);
    applyMapLabelLanguage(map, "ja");
    expect(layers[0].layout?.["text-field"]).toEqual(labelExpression("ja"));
    applyMapLabelLanguage(map, "local");
    expect(layers[0].layout?.["text-field"]).toEqual(["get", "name"]);
    expect(layers[1].layout?.["text-field"]).toEqual(["get", "name"]);
  });

  it("重复调用幂等：同一语言再次调用不再写", () => {
    const layers = sampleLayers();
    const map = fakeMap(layers);
    applyMapLabelLanguage(map, "zh-CN");
    const n = map.calls.length;
    applyMapLabelLanguage(map, "zh-CN");
    expect(map.calls).toHaveLength(n);
    applyMapLabelLanguage(map, "en");
    applyMapLabelLanguage(map, "local");
    applyMapLabelLanguage(map, "local");
    expect(layers[0].layout?.["text-field"]).toEqual(["get", "name"]);
  });

  it("从 local 切回其他语言仍然生效（[\"get\",\"name\"] 本身也识别为地名）", () => {
    const layers = sampleLayers();
    const map = fakeMap(layers);
    applyMapLabelLanguage(map, "local");
    applyMapLabelLanguage(map, "zh-CN");
    expect(layers[0].layout?.["text-field"]).toEqual(labelExpression("zh-CN"));
    applyMapLabelLanguage(map, "en");
    expect(layers[0].layout?.["text-field"]).toEqual(labelExpression("en"));
  });

  it("only 限定时不改项目自己的叠加图层", () => {
    const layers = sampleLayers();
    const map = fakeMap(layers);
    applyMapLabelLanguage(map, "en", new Set([layers[0].id]));
    expect(map.calls.map((c) => c.id)).toEqual([layers[0].id]);
  });

  it("getStyle 抛错（样式未就绪）时静默跳过", () => {
    const map = { getStyle: () => { throw new Error("not ready"); }, setLayoutProperty: () => {} };
    expect(() => applyMapLabelLanguage(map, "ja")).not.toThrow();
  });
});

describe("地图标注语言备份往返", () => {
  const base = {
    theme: DEFAULTS.theme, followSystemTheme: DEFAULTS.followSystemTheme, accent: DEFAULTS.accent,
    font: DEFAULTS.font, zoom: DEFAULTS.zoom, modalFx: DEFAULTS.modalFx, motion: DEFAULTS.motion,
    uiStyle: DEFAULTS.uiStyle, mapLabelLanguage: "ja" as const,
  };

  it("导出/导入保留 mapLabelLanguage", () => {
    const cfg = buildAppearanceConfig(base, EXTRA_DEFAULTS, "zh-CN");
    const r = parseAppearanceConfig(JSON.stringify(cfg));
    expect(r.ok && r.config.mapLabelLanguage).toBe("ja");
    expect(r.ok && r.ignored).toEqual([]);
  });

  it("非法值回退 ui 并记入 ignored", () => {
    const cfg = { ...buildAppearanceConfig(base, EXTRA_DEFAULTS, "zh-CN"), mapLabelLanguage: "xx" };
    const r = parseAppearanceConfig(JSON.stringify(cfg));
    expect(r.ok && r.config.mapLabelLanguage).toBe("ui");
    expect(r.ok && r.ignored).toContain("mapLabelLanguage");
  });
});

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

describe("p8MapLabels 三语目录", () => {
  const tables: [string, Record<string, Trio>][] = [["P8_MAP_LABELS", P8_MAP_LABELS]];

  it("三语齐全", () => {
    for (const [name, table] of tables) expect(incompleteIds(table), name).toEqual([]);
  });

  it("中英日占位符一致", () => {
    const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const [name, table] of tables) {
      for (const [id, row] of Object.entries(table)) {
        expect(ph(row.en), `${name}.${id} en`).toEqual(ph(row["zh-CN"]));
        expect(ph(row.ja), `${name}.${id} ja`).toEqual(ph(row["zh-CN"]));
      }
    }
  });

  it("日文没有简体专用字形", () => {
    for (const [name, table] of tables) {
      for (const [id, row] of Object.entries(table)) {
        expect(row.ja.match(SIMPLIFIED_RE)?.[0] ?? "", `${name}.${id}`).toBe("");
      }
    }
  });

  it("五个设置项都有名称与说明的目录键", () => {
    for (const [id, keys] of Object.entries(MAP_LABEL_OPTION_KEYS)) {
      expect(P8_MAP_LABELS[keys.name], `${id}.name`).toBeDefined();
      expect(P8_MAP_LABELS[keys.sub], `${id}.sub`).toBeDefined();
    }
  });
});
