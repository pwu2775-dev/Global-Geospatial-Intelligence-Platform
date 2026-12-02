import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalQuery, demoKey, demoKeyOf, isApiUrl, paramsFromSearch, splitUrl, type RawParam } from "./key";

/** 与浏览器 crypto.subtle 等价的 sha1，node 环境下直接用。 */
const sha1 = async (text: string) => createHash("sha1").update(text, "utf8").digest("hex").slice(0, 16);

interface Vector {
  input_path: string;
  params: [string, string][];
  path: string;
  canonical_query: string;
  file: string;
}

const vectorsFile = resolve(__dirname, "../../../scripts/demo/key-vectors.json");
const vectors: Vector[] = JSON.parse(readFileSync(vectorsFile, "utf8")).vectors;

describe("演示快照键：逐条对拍 scripts/demo/key-vectors.json", () => {
  it("向量文件存在且非空", () => {
    expect(vectors.length).toBeGreaterThan(0);
  });

  it.each(vectors.map((v, i) => [v.input_path || `#${i}`, v] as const))("%s", async (_label, v) => {
    const key = await demoKeyOf(v.input_path, v.params, sha1);
    expect(key.path).toBe(v.path);
    expect(key.canonicalQuery).toBe(v.canonical_query);
    expect(key.file).toBe(v.file);
  });

  it("浏览器 crypto.subtle 的 sha1 与 node 一致（demoKey 默认实现）", async () => {
    const v = vectors[1];
    const key = await demoKey(`/api/v1${v.input_path}?limit=30&hours=24`, "/api/v1");
    expect(key.file).toBe(v.file);
  });
});

describe("演示快照键：URL 解析", () => {
  it("相对 /api/v1 前缀", async () => {
    const k = await demoKey("/api/v1/news/headlines?limit=30&hours=24", "/api/v1", sha1);
    expect(k.path).toBe("/news/headlines");
    expect(k.canonicalQuery).toBe("hours=24&limit=30");
    expect(k.file).toBe(vectors[1].file);
  });

  it("axios 风格：url 不带前缀、参数另给", async () => {
    const k = await demoKeyOf("news/headlines", [["limit", "30"], ["hours", "24"]], sha1);
    expect(k.file).toBe(vectors[1].file);
  });

  it("带 VITE_API_BASE_URL 的绝对地址", async () => {
    const base = "https://api.example.com/api/v1";
    const k = await demoKey(`${base}/geo/search?q=%E5%8C%97%E4%BA%AC%20%E5%A4%A9%E5%AE%89%E9%97%A8&lang=zh-CN`, base, sha1);
    expect(k.file).toBe(vectors[4].file);
  });

  it("isApiUrl 只认指向 API 前缀的地址", () => {
    const base = "/api/v1";
    expect(isApiUrl("/api/v1/news/headlines", base)).toBe(true);
    expect(isApiUrl("/api/v1", base)).toBe(true);
    expect(isApiUrl("/demo-data/x/_.json", base)).toBe(false);
    expect(isApiUrl("https://tiles.example.com/x/1/2.png", base)).toBe(false);
    expect(isApiUrl("/media/macro/world.json", base)).toBe(false);
    expect(isApiUrl("https://api.example.com/api/v1/x", "https://api.example.com/api/v1")).toBe(true);
  });

  it("paramsFromSearch 解码 + 与 %20，保留重复 key 与顺序", () => {
    expect(paramsFromSearch("?q=a+b&k=x&k=a&empty=")).toEqual([["q", "a b"], ["k", "x"], ["k", "a"], ["empty", ""]]);
  });

  it("canonicalQuery 丢弃空值并按 (key, value) 排序", () => {
    const pairs: RawParam[] = [["z", "1"], ["a", ""], ["a", "2"]];
    expect(canonicalQuery(pairs)).toBe("a=2&z=1");
    expect(canonicalQuery([["z", undefined as unknown as string]])).toBe("");
  });

  it("splitUrl 处理尾斜杠与空查询", () => {
    expect(splitUrl("/api/v1/news/headlines/?", "/api/v1")).toEqual({ path: "news/headlines", params: [] });
    expect(splitUrl("/api/v1/a", "/api/v1")).toEqual({ path: "a", params: [] });
  });
});

describe("demoKeyCandidates", () => {
  it("精确键 → 去掉易变参数 → 固定替身，去重", async () => {
    const { demoKeyCandidates } = await import("./key");
    const sha = async (s: string) => require("node:crypto").createHash("sha1").update(s).digest("hex").slice(0, 16);
    const solar = await demoKeyCandidates("/api/v1/space/solar-system/positions?at=2026-12-01T14:24:18.885Z", "/api/v1", sha);
    expect(solar).toHaveLength(2);
    expect(solar[1].canonicalQuery).toBe("at=%40snapshot");
    const news = await demoKeyCandidates("/api/v1/macro/series?country=WLD&start=2015&end=2026", "/api/v1", sha);
    expect(news[1].canonicalQuery).toBe("country=WLD");
    const air = await demoKeyCandidates("/api/v1/aircraft/live?limit=3000&bbox=1,2,3,4", "/api/v1", sha);
    expect(air).toHaveLength(3);
    expect(air[2].canonicalQuery).toBe("bbox=-180%2C-90%2C180%2C90&limit=3000");
    const plain = await demoKeyCandidates("/api/v1/news/sources", "/api/v1", sha);
    expect(plain).toHaveLength(1);
  });
});
