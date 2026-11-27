/**
 * 守门：日文列不能直接抄中文。
 *
 * 判据：ja 与 zh-CN 完全相同，且含简体专用字形（日文不会这样写）。
 * 「中心」「分析」「地震」这类中日同形词不含简体专用字形，不受影响。
 */

import { describe, expect, it } from "vitest";
import type { Trio } from "./catalog";

const SIMPLIFIED_ONLY = /[气设图层经纬对时发后实现观测报预记录载过达运飞机场电视广节码标压强风云阴雾冻轻阵见长应册营为绘势务续个变级别计线虚蓝仅请门准无则显热带详检宽调质砾暂离询启关货军业极较满员网远谐队绝户听进优污严确叠绿涨盖处窗几历拖动东车拉艘]/u;

const modules = import.meta.glob("./catalogs/*.ts", { eager: true }) as Record<string, Record<string, unknown>>;

function isTrio(value: unknown): value is Trio {
  return !!value && typeof value === "object" && typeof (value as Trio)["zh-CN"] === "string" && typeof (value as Trio).ja === "string";
}

describe("日文目录", () => {
  it("没有原样抄中文的条目", () => {
    const copied: string[] = [];
    for (const [file, mod] of Object.entries(modules)) {
      for (const [name, table] of Object.entries(mod)) {
        if (!table || typeof table !== "object") continue;
        for (const [id, row] of Object.entries(table as Record<string, unknown>)) {
          if (isTrio(row) && row.ja === row["zh-CN"] && SIMPLIFIED_ONLY.test(row.ja)) copied.push(`${file} ${name}.${id}: ${row.ja}`);
        }
      }
    }
    expect(copied).toEqual([]);
  });
});
