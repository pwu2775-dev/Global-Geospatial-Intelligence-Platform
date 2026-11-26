import { describe, expect, it } from "vitest";
import { applySettings, collectSettings, groupOfKey, parseSettings, scrubValue, SETTINGS_SCHEMA } from "./settingsBundle";

function fakeStorage(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    dump: () => Object.fromEntries(m),
  };
}

describe("设置白名单与清洗", () => {
  it("只认白名单键，密钥相关键永不导出", () => {
    expect(groupOfKey("ggip-appearance")?.id).toBe("appearance");
    expect(groupOfKey("ggip-solar-units")?.id).toBe("workspace");
    expect(groupOfKey("ggip-user-pins")?.optional).toBe(true);
    for (const k of ["ggip-maptiler-frontend-keys", "ggip-mapillary-key-idx", "ggip-protomaps-url", "ggip-ui-settings", "other-app", "ggip-unknown", "ggip-api-token"]) {
      expect(groupOfKey(k)).toBeNull();
    }
  });
  it("界面语言键 ggip-locale 已登记进外观分组，导出不含任何密钥", () => {
    expect(groupOfKey("ggip-locale")?.id).toBe("appearance");
    const b = collectSettings(fakeStorage({ "ggip-locale": JSON.stringify({ state: { language: "ja" }, version: 0 }) }), { now: new Date("2026-11-26T00:00:00Z") });
    expect(b.entries.some((e) => e.key === "ggip-locale")).toBe(true);
    const text = JSON.stringify(b);
    expect(text).toContain("ggip-locale");
    // 语言值只可能是 zh-CN/en/ja，绝不应出现任何密钥形态的字段
    expect(text).not.toMatch(/(api[-_ ]?key|token|secret|password|credential|authorization)/i);
  });
  it("递归丢弃疑似密钥的属性并去掉 URL 里的 key= 参数", () => {
    const stats = { redacted: 0 };
    const out = scrubValue({
      a: 1, apiKey: "sk-123",
      nested: { Authorization: "Bearer x", ok: "https://t.example/{z}.png?key=ABCDEF&x=1" },
      list: [{ token: "t", v: 2 }],
    }, stats) as { apiKey?: string; nested: { Authorization?: string; ok: string }; list: unknown[] };
    expect(out.apiKey).toBeUndefined();
    expect(out.nested.Authorization).toBeUndefined();
    expect(out.nested.ok).toBe("https://t.example/{z}.png?key=REDACTED&x=1");
    expect(out.list[0]).toEqual({ v: 2 });
    expect(stats.redacted).toBe(4);
  });
});

describe("导出 / 导入", () => {
  const store = () => fakeStorage({
    "ggip-appearance": JSON.stringify({ state: { theme: "dark", accent: "#44ff88" }, version: 1 }),
    "ggip-sidebar-w": "420",
    "ggip-cesium-layers": "closed",
    "ggip-map-settings": JSON.stringify({ state: { activeBasemapId: "openhistoricalmap", historicalMapYear: 1708, customTileUrl: "https://x/t/{z}.png?api_key=SECRET" }, version: 0 }),
    "ggip-maptiler-frontend-keys": "KEY1,KEY2",
    "ggip-user-pins": JSON.stringify({ state: { pins: [{ id: 1 }] } }),
    unrelated: "x",
  });

  it("导出默认不含我的数据与任何密钥，文本里搜不到密钥内容", () => {
    const b = collectSettings(store(), { now: new Date("2026-11-26T00:00:00Z") });
    const text = JSON.stringify(b);
    expect(b.schema).toBe(SETTINGS_SCHEMA);
    expect(b.entries.map((e) => e.key)).toEqual(["ggip-appearance", "ggip-cesium-layers", "ggip-map-settings", "ggip-sidebar-w"]);
    expect(text).not.toContain("KEY1");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("ggip-user-pins");
    expect(b.redacted).toBeGreaterThan(0);
  });
  it("勾选包含我的数据时才带图钉等", () => {
    expect(collectSettings(store(), { includeData: true }).entries.some((e) => e.key === "ggip-user-pins")).toBe(true);
  });
  it("往返：导出再导入到另一个实例，值一致（含非 JSON 的纯字符串）", () => {
    const text = JSON.stringify(collectSettings(store()));
    const r = parseSettings(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const b = fakeStorage({ "ggip-sidebar-w": "300" });
    const written = applySettings(r.parsed.bundle, b);
    expect(written).toContain("ggip-appearance");
    expect(b.getItem("ggip-sidebar-w")).toBe("420");
    expect(b.getItem("ggip-cesium-layers")).toBe("closed");
    expect(JSON.parse(b.getItem("ggip-map-settings")!).state.historicalMapYear).toBe(1708);
    expect(b.getItem("ggip-maptiler-frontend-keys")).toBeNull();
  });
  it("导入端也会拒绝被人手工塞进去的密钥与未登记键，并可只应用选中的分组", () => {
    const evil = JSON.stringify({ schema: SETTINGS_SCHEMA, version: 1, exportedAt: "", entries: [
      { key: "ggip-maptiler-frontend-keys", value: "K", raw: true },
      { key: "ggip-appearance", value: { state: { theme: "light", apiKey: "leak" } } },
      { key: "ggip-sidebar-w", value: 500 },
      { key: "evil", value: 1 },
    ] });
    const r = parseSettings(evil);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.parsed.ignored).toEqual(["ggip-maptiler-frontend-keys", "evil"]);
    expect(JSON.stringify(r.parsed.bundle)).not.toContain("leak");
    const s = fakeStorage({});
    applySettings(r.parsed.bundle, s, ["layout"]);
    expect(s.dump()).toEqual({ "ggip-sidebar-w": "500" });
  });
  it("格式不对、版本过新、空内容都给出明确错误", () => {
    expect(parseSettings("not json")).toMatchObject({ ok: false });
    expect(parseSettings(JSON.stringify({ hello: 1 }))).toMatchObject({ ok: false });
    expect(parseSettings(JSON.stringify({ schema: SETTINGS_SCHEMA, version: 99, entries: [] }))).toMatchObject({ ok: false });
    expect(parseSettings(JSON.stringify({ schema: SETTINGS_SCHEMA, version: 1, entries: [{ key: "evil", value: 1 }] }))).toMatchObject({ ok: false });
  });
});


describe("提示音设置", () => {
  it("ggip-sound 属于外观分组，可导出", () => {
    expect(groupOfKey("ggip-sound")?.id).toBe("appearance");
    expect(groupOfKey("ggip-alerts-seen")).toBeNull();
  });
});
