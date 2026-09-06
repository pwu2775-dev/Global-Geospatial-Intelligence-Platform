import { describe, expect, it } from "vitest";
import {
  computeMosaicPlan,
  getMosaicSource,
  lonToTileX,
  latToTileY,
  CHUNK_DIM,
  MAX_TILE_COUNT,
  MOSAIC_SOURCES,
  planExceedsLimit,
  splitPlanIntoChunks,
} from "./tileMosaic";

describe("lonToTileX / latToTileY", () => {
  it("经度 -180/0/180 在任意缩放级别下映射到瓦片列 0 / 半程 / 满程", () => {
    expect(lonToTileX(-180, 4)).toBeCloseTo(0, 6);
    expect(lonToTileX(180, 4)).toBeCloseTo(16, 6);
    expect(lonToTileX(0, 4)).toBeCloseTo(8, 6);
  });

  it("赤道纬度 0 映射到瓦片网格竖直中点", () => {
    expect(latToTileY(0, 4)).toBeCloseTo(8, 6);
  });

  it("接近墨卡托极限纬度时行坐标趋近网格边界", () => {
    expect(latToTileY(85.05112878, 2)).toBeCloseTo(0, 1);
    expect(latToTileY(-85.05112878, 2)).toBeCloseTo(4, 1);
  });
});

describe("computeMosaicPlan", () => {
  it("选区经度边界恰好对齐单片瓦片时列数为 1", () => {
    // zoom=10 时全球分 1024 格；取瓦片列 512 的精确经度边界（纬度用较宽范围，只验证列方向对齐）
    const zoom = 10;
    const n = 2 ** zoom;
    const west = (512 / n) * 360 - 180;
    const east = ((512 + 1) / n) * 360 - 180;
    const plan = computeMosaicPlan({ west, south: -1, east, north: 1 }, zoom);
    expect(plan.cols).toBe(1);
    expect(plan.tileCount).toBe(plan.cols * plan.rows);
    expect(plan.fullWidthPx).toBe(256);
    expect(plan.cropWidth).toBeLessThanOrEqual(plan.fullWidthPx);
    expect(plan.cropX).toBeGreaterThanOrEqual(0);
  });

  it("选区跨越多片瓦片时行列数与总瓦片数一致", () => {
    const plan = computeMosaicPlan({ west: -0.05, south: -0.05, east: 0.05, north: 0.05 }, 14);
    expect(plan.cols).toBeGreaterThan(1);
    expect(plan.rows).toBeGreaterThan(1);
    expect(plan.tileCount).toBe(plan.cols * plan.rows);
  });

  it("裁切尺寸不超过完整拼接画布尺寸", () => {
    const plan = computeMosaicPlan({ west: 116.3, south: 39.9, east: 116.4, north: 40.0 }, 16);
    expect(plan.cropWidth).toBeLessThanOrEqual(plan.fullWidthPx);
    expect(plan.cropHeight).toBeLessThanOrEqual(plan.fullHeightPx);
    expect(plan.cropX + plan.cropWidth).toBeLessThanOrEqual(plan.fullWidthPx);
    expect(plan.cropY + plan.cropHeight).toBeLessThanOrEqual(plan.fullHeightPx);
  });

  it("west/east 或 south/north 颠倒传入时自动规范化", () => {
    const a = computeMosaicPlan({ west: 10, south: 20, east: 5, north: 15 }, 8);
    const b = computeMosaicPlan({ west: 5, south: 15, east: 10, north: 20 }, 8);
    expect(a).toEqual(b);
  });
});

describe("planExceedsLimit", () => {
  it("瓦片总数超过上限时判定超限", () => {
    const plan = computeMosaicPlan({ west: -1, south: -1, east: 1, north: 1 }, 19);
    expect(plan.tileCount).toBeGreaterThan(MAX_TILE_COUNT);
    expect(planExceedsLimit(plan)).toBe(true);
  });

  it("小范围选区不超限", () => {
    const plan = computeMosaicPlan({ west: 116.39, south: 39.9, east: 116.395, north: 39.905 }, 17);
    expect(planExceedsLimit(plan)).toBe(false);
  });
});

describe("splitPlanIntoChunks", () => {
  it("选区尺寸不超过单块上限时只切出一块，且与原 plan 裁切范围完全一致", () => {
    const plan = computeMosaicPlan({ west: 116.39, south: 39.9, east: 116.395, north: 39.905 }, 17);
    const chunks = splitPlanIntoChunks(plan, CHUNK_DIM);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].cropWidth).toBe(plan.cropWidth);
    expect(chunks[0].cropHeight).toBe(plan.cropHeight);
    expect(chunks[0].cropX).toBe(plan.cropX);
    expect(chunks[0].cropY).toBe(plan.cropY);
    expect(chunks[0].colStart).toBe(plan.colStart);
    expect(chunks[0].rowStart).toBe(plan.rowStart);
  });

  it("超过单块上限的选区按瓦片网格切分为多块，且每块尺寸不超过 chunkDim", () => {
    // 人为构造一个 10x10 瓦片、每块限 4 片瓦片宽的场景（chunkDim=4*tileSize）
    const plan = computeMosaicPlan({ west: -0.3, south: -0.3, east: 0.3, north: 0.3 }, 12);
    expect(plan.cols).toBeGreaterThan(4);
    const chunkDim = 4 * 256;
    const chunks = splitPlanIntoChunks(plan, chunkDim, 256);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.fullWidthPx).toBeLessThanOrEqual(chunkDim);
      expect(c.fullHeightPx).toBeLessThanOrEqual(chunkDim);
    }
  });

  it("每片瓦片恰好被分配到一个分块，不重复不遗漏", () => {
    const plan = computeMosaicPlan({ west: -0.3, south: -0.3, east: 0.3, north: 0.3 }, 12);
    const chunks = splitPlanIntoChunks(plan, 4 * 256, 256);
    const totalTiles = chunks.reduce((s, c) => s + c.tileCount, 0);
    expect(totalTiles).toBe(plan.tileCount);

    const seen = new Set<string>();
    for (const c of chunks) {
      for (let r = 0; r < c.rows; r++) {
        for (let col = 0; col < c.cols; col++) {
          const key = `${c.rowStart + r},${c.colStart + col}`;
          expect(seen.has(key)).toBe(false);
          seen.add(key);
        }
      }
    }
    expect(seen.size).toBe(plan.tileCount);
  });

  it("按行/列拼接每块的裁切尺寸，总和等于原选区的裁切尺寸", () => {
    const plan = computeMosaicPlan({ west: -0.3, south: -0.3, east: 0.3, north: 0.3 }, 12);
    const chunks = splitPlanIntoChunks(plan, 4 * 256, 256);
    const chunkColsN = Math.max(...chunks.map((c) => c.chunkCol)) + 1;
    const chunkRowsN = Math.max(...chunks.map((c) => c.chunkRow)) + 1;

    const firstRowWidth = chunks
      .filter((c) => c.chunkRow === 0)
      .sort((a, b) => a.chunkCol - b.chunkCol)
      .reduce((s, c) => s + c.cropWidth, 0);
    expect(firstRowWidth).toBe(plan.cropWidth);

    const firstColHeight = chunks
      .filter((c) => c.chunkCol === 0)
      .sort((a, b) => a.chunkRow - b.chunkRow)
      .reduce((s, c) => s + c.cropHeight, 0);
    expect(firstColHeight).toBe(plan.cropHeight);

    expect(chunkColsN * chunkRowsN).toBe(chunks.length);
  });
});

describe("MOSAIC_SOURCES", () => {
  it("每个信源都能按 z/x/y 生成合法 URL", () => {
    for (const source of MOSAIC_SOURCES) {
      const url = source.buildUrl(10, 512, 384, 26334);
      expect(url).toMatch(/^https?:\/\/|^\/api/);
      expect(url).toContain("10");
    }
  });

  it("getMosaicSource 未知 id 回退到第一项", () => {
    expect(getMosaicSource("not-a-real-source")).toBe(MOSAIC_SOURCES[0]);
    expect(getMosaicSource("esri-wayback").id).toBe("esri-wayback");
  });
});
