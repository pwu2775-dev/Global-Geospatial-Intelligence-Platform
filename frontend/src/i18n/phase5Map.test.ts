import { describe, expect, it } from "vitest";
import { translate } from "./engine";
import zh from "./locales/zh-CN";
import { basemapCatalog } from "../utils/basemapCatalog";
import { hasBasemapSourceTranslation, localizedBasemapSource } from "./basemapNames";
import { incompleteIds } from "./catalog";
import { DETAIL } from "./catalogs/detail";
import { LAYER_DESC } from "./catalogs/layerDesc";
import { LEGEND } from "./catalogs/legend";
import { formatDecimal } from "./format";

describe("map chrome localization", () => {
  it("covers registered descriptions, details and legends", () => {
    for (const catalog of [DETAIL, LAYER_DESC, LEGEND]) expect(incompleteIds(catalog)).toEqual([]);
  });

  it("keeps decimal precision and formats groups only when requested", () => {
    for (const language of ["zh-CN", "en", "ja"] as const) {
      expect(formatDecimal(1234.5, language, 2)).toBe("1234.50");
      expect(formatDecimal(1234.5, language, 2, true)).toBe("1,234.50");
    }
  });
  it("translates every toolbar label and hint", () => {
    for (const key of Object.keys(zh.tools)) for (const lang of ["en", "ja"] as const) {
      expect(translate(lang, `tools.${key}`), `${lang}:${key}`).not.toBe(zh.tools[key as keyof typeof zh.tools]);
    }
  });
  it("has a source for every basemap in each language", () => {
    for (const hasKey of [false, true]) for (const bm of basemapCatalog(hasKey)) for (const lang of ["en", "ja"] as const) {
      expect(hasBasemapSourceTranslation(bm.id), bm.id).toBe(true);
      expect(localizedBasemapSource(bm.id, lang, bm.source), `${lang}:${bm.id}`).toBeTruthy();
      expect(localizedBasemapSource(bm.id, lang, bm.source)).not.toMatch(/[贡与]/);
    }
  });
});
