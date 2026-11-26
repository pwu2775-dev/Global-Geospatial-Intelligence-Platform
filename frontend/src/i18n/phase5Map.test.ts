import { describe, expect, it } from "vitest";
import { translate } from "./engine";
import zh from "./locales/zh-CN";
import { basemapCatalog } from "../utils/basemapCatalog";
import { hasBasemapSourceTranslation, localizedBasemapSource } from "./basemapNames";

describe("map chrome localization", () => {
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
