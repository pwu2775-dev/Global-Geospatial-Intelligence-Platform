import { describe, expect, it } from "vitest";
import { incompleteIds, type Trio } from "./catalog";
import { SERVICE_NAME_TEXT } from "./catalogs/serviceNames";
import { SERVICE_TOPOLOGY } from "../utils/serviceConsumers";

const names = SERVICE_NAME_TEXT as Record<string, Trio>;

describe("SERVICE_NAME_TEXT", () => {
  it("每个拓扑登记的信源都有 zh-CN / en / ja 三条名称", () => {
    expect(incompleteIds(names)).toEqual([]);
  });

  it("拓扑表的 name 全部来自目录，且与 zh-CN 文案一致", () => {
    const missing = Object.entries(SERVICE_TOPOLOGY)
      .filter(([id, entry]) => !names[id] || entry.name !== names[id]["zh-CN"])
      .map(([id, entry]) => `${id}:${entry.name}`);
    expect(missing).toEqual([]);
  });

  it("en 名称不得整条回退成中文", () => {
    const identical = Object.entries(names)
      .filter(([, row]) => row.en === row["zh-CN"] && /\p{Script=Han}/u.test(row.en))
      .map(([id]) => id);
    expect(identical).toEqual([]);
  });
});
