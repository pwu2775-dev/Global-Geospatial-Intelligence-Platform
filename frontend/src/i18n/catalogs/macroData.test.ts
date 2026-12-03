import { describe, expect, it } from "vitest";
import { incompleteIds } from "../catalog";
import { MACRO_DATA_TEXT } from "./macroData";

describe("macro generated text catalog", () => {
  it("covers every stable metric, feed and risk ID in all languages", () => {
    const ids = [
      "live.note", ...["flights", "ships", "earthquakes", "cyclones", "fires", "outages", "hazards"].flatMap(id => ["label", "unit", "source", "coverage", "method"].map(field => `live.count.${id}.${field}`)),
      ...["flights", "ships"].flatMap(id => ["label", "coverage"].map(field => `live.count.${id}.${field}.bbox`)),
      ...["nasdaq", "us_mkt_rate", "usdebt", "kev", "wti", "brent", "rwtc", "rbrte"].flatMap(id => ["label", "unit", "source"].map(field => `live.daily.${id}.${field}`)),
      "live.daily.us_mkt_rate.source.monthly", "feed.note",
      ...["news", "tech", "disaster", "health", "nature", "quake", "network", "cyber"].map(id => `feed.category.${id}`),
      ...["gdelt", "unnews", "aljazeera", "hn", "gdacs", "who", "eonet", "usgs", "ioda", "kev", "nvd"].map(id => `feed.source.${id}`),
      ...["rss", "outbreak", "magnitude", "outageDuration", "kev", "ransomware", "kevVendorRansomware"].map(id => `feed.detail.${id}`),
      ...["quake", "quakeUnknown", "outage", "kev"].map(id => `feed.title.${id}`),
      ...["war", "disease", "natural"].map(id => `risk.category.${id}`),
      ...["acled", "who", "gdacs", "usgs", "gdelt"].map(id => `risk.period.${id}`),
      ...["note", "acledUnconfigured", "credentialsUnavailable", "staleNews", "newsContext", "undatedContext", "sourceUnavailable", "limit.records", "limit.who", "limit.cache", "limit.history"].map(id => `risk.${id}`),
      ...["brics", "asean", "sco", "g7", "gcc"].map(id => `org.membership.${id}`),
    ];
    expect(ids.filter(id => !MACRO_DATA_TEXT[id])).toEqual([]);
    expect(incompleteIds(MACRO_DATA_TEXT)).toEqual([]);
    expect(Object.entries(MACRO_DATA_TEXT).filter(([, row]) => /[\u4e00-\u9fff]/.test(row.en)).map(([id]) => id)).toEqual([]);
    // These words and the magnitude template are written identically in Japanese.
    const sharedJapanese = new Set(["feed.category.health", "feed.category.quake", "feed.title.quake", "feed.title.quakeUnknown"]);
    expect(Object.entries(MACRO_DATA_TEXT).filter(([id, row]) => !sharedJapanese.has(id) && /[\u4e00-\u9fff]/.test(row["zh-CN"]) && row.ja === row["zh-CN"]).map(([id]) => id)).toEqual([]);
  });
});
