/**
 * globe 投影 CPU 侧复刻的正确性断言。
 *
 * 这套公式是照抄 maplibre-gl 着色器的，用于把"离地悬浮点"定位到屏幕上。
 * 错了的表现是标注偏移几个像素——肉眼极难发现，却会让高度判读失真，
 * 所以这里锁定它的数学性质而非具体像素值。
 */

import { describe, it, expect } from "vitest";
import {
  GLOBE_RADIUS, hexToRGB01, lngLatToMercXY, mat4MulVec4,
  projectToSphere, projectTileFor3D_JS, clipToContainerPx,
  type ProjectionSnapshot,
} from "./globeProjection";

/** 整块瓦片覆盖全球时的 tileMercatorCoords */
const WHOLE_WORLD: [number, number, number, number] = [0, 0, 1, 1];

function identity(): Float64Array {
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}

const IDENTITY_PD: ProjectionSnapshot = {
  mainMatrix: identity(),
  fallbackMatrix: identity(),
  tileMercatorCoords: WHOLE_WORLD,
  projectionTransition: 1,     // 纯球面
};

describe("lngLatToMercXY", () => {
  it("本初子午线赤道位于墨卡托平面中心", () => {
    const [x, y] = lngLatToMercXY(0, 0);
    expect(x).toBeCloseTo(0.5, 6);
    expect(y).toBeCloseTo(0.5, 6);
  });

  it("经度线性映射，纬度向北减小", () => {
    expect(lngLatToMercXY(180, 0)[0]).toBeCloseTo(1, 6);
    expect(lngLatToMercXY(-180, 0)[0]).toBeCloseTo(0, 6);
    expect(lngLatToMercXY(0, 45)[1]).toBeLessThan(0.5);   // 北半球 y 更小
    expect(lngLatToMercXY(0, -45)[1]).toBeGreaterThan(0.5);
  });
});

describe("projectToSphere", () => {
  it("输出恒在单位球面上", () => {
    for (const [lon, lat] of [[0, 0], [120, 35], [-74, 40.7], [0, 84], [180, -60]]) {
      const [mx, my] = lngLatToMercXY(lon, lat);
      const p = projectToSphere(mx, my, WHOLE_WORLD);
      const len = Math.hypot(p[0], p[1], p[2]);
      expect(len).toBeCloseTo(1, 6);
    }
  });

  it("纬度决定 y 分量：北正南负、赤道为零", () => {
    const at = (lat: number) => projectToSphere(...lngLatToMercXY(0, lat), WHOLE_WORLD)[1];
    expect(at(0)).toBeCloseTo(0, 6);
    expect(at(45)).toBeCloseTo(Math.sin(Math.PI / 4), 5);
    expect(at(-45)).toBeCloseTo(-Math.sin(Math.PI / 4), 5);
    expect(at(60)).toBeGreaterThan(at(30));
  });

  it("对径点在球面上互为相反向量", () => {
    const a = projectToSphere(...lngLatToMercXY(0, 0), WHOLE_WORLD);
    const b = projectToSphere(...lngLatToMercXY(180, 0), WHOLE_WORLD);
    expect(a[0] + b[0]).toBeCloseTo(0, 5);
    expect(a[2] + b[2]).toBeCloseTo(0, 5);
  });
});

describe("projectTileFor3D_JS", () => {
  it("海拔沿球心径向放大，方向不变、长度按 1+h/R 增长", () => {
    const [mx, my] = lngLatToMercXY(116.4, 39.9);
    const ground = projectTileFor3D_JS(mx, my, 0, IDENTITY_PD);
    const h = 12000;                                   // 客机巡航高度
    const up = projectTileFor3D_JS(mx, my, h, IDENTITY_PD);

    const lg = Math.hypot(ground[0], ground[1], ground[2]);
    const lu = Math.hypot(up[0], up[1], up[2]);
    expect(lu / lg).toBeCloseTo(1 + h / GLOBE_RADIUS, 9);

    // 方向一致（径向偏移，不是任意方向）
    const cos = (ground[0] * up[0] + ground[1] * up[1] + ground[2] * up[2]) / (lg * lu);
    expect(cos).toBeCloseTo(1, 9);
  });

  it("真实比例下客机高度的相对偏移约为 0.19%", () => {
    // 这正是"看上去仍然贴地"的原因，把它固化成断言以免日后被误当作 bug 改掉
    expect(12000 / GLOBE_RADIUS).toBeCloseTo(0.00188, 5);
  });

  it("海拔为 0 时与地表点重合", () => {
    const [mx, my] = lngLatToMercXY(-0.13, 51.5);
    const a = projectTileFor3D_JS(mx, my, 0, IDENTITY_PD);
    const s = projectToSphere(mx, my, WHOLE_WORLD);
    expect(a[0]).toBeCloseTo(s[0], 9);
    expect(a[1]).toBeCloseTo(s[1], 9);
    expect(a[2]).toBeCloseTo(s[2], 9);
  });

  it("projectionTransition=0 时完全走平面回退矩阵", () => {
    const flat: ProjectionSnapshot = { ...IDENTITY_PD, projectionTransition: 0 };
    const [mx, my] = lngLatToMercXY(120, 30);
    const r = projectTileFor3D_JS(mx, my, 5000, flat);
    // 单位回退矩阵下应原样输出 (mx, my, elev, 1)
    expect(r[0]).toBeCloseTo(mx, 9);
    expect(r[1]).toBeCloseTo(my, 9);
    expect(r[2]).toBeCloseTo(5000, 9);
  });
});

describe("clipToContainerPx", () => {
  const front: [number, number, number] = [0, 0, 1];

  it("裁剪空间原点映射到画面中心", () => {
    const pt = clipToContainerPx([0, 0, 0, 1], 800, 600, front, front);
    expect(pt).not.toBeNull();
    expect(pt!.x).toBeCloseTo(400, 6);
    expect(pt!.y).toBeCloseTo(300, 6);
  });

  it("NDC 的 y 轴朝上而屏幕像素朝下", () => {
    const top = clipToContainerPx([0, 1, 0, 1], 800, 600, front, front)!;
    expect(top.y).toBeCloseTo(0, 6);          // NDC y=+1 → 屏幕顶部
    const bottom = clipToContainerPx([0, -1, 0, 1], 800, 600, front, front)!;
    expect(bottom.y).toBeCloseTo(600, 6);
  });

  it("相机背后的点不返回坐标", () => {
    expect(clipToContainerPx([0, 0, 0, -1], 800, 600, front, front)).toBeNull();
    expect(clipToContainerPx([0, 0, 0, 0], 800, 600, front, front)).toBeNull();
  });

  it("地球背面的点被剔除，正面保留", () => {
    const back: [number, number, number] = [0, 0, -1];
    expect(clipToContainerPx([0, 0, 0, 1], 800, 600, back, front)).toBeNull();
    expect(clipToContainerPx([0, 0, 0, 1], 800, 600, front, front)).not.toBeNull();
    // 边缘略微越过 90° 仍保留（阈值 -0.05，避免地平线附近闪烁）
    const edge: [number, number, number] = [Math.sin(0.02), 0, -0.02];
    expect(clipToContainerPx([0, 0, 0, 1], 800, 600, edge, front)).not.toBeNull();
  });
});

describe("mat4MulVec4", () => {
  it("按列主序解读矩阵（WebGL 约定）", () => {
    const m = new Float64Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    m[12] = 10; m[13] = 20; m[14] = 30;     // 列主序下的平移分量
    expect(mat4MulVec4(m, [1, 2, 3, 1])).toEqual([11, 22, 33, 1]);
    // w=0 的方向向量不受平移影响
    expect(mat4MulVec4(m, [1, 2, 3, 0])).toEqual([1, 2, 3, 0]);
  });
});

describe("hexToRGB01", () => {
  it("支持 6 位与 3 位写法，归一化到 0..1", () => {
    expect(hexToRGB01("#ffffff")).toEqual([1, 1, 1]);
    expect(hexToRGB01("#000000")).toEqual([0, 0, 0]);
    expect(hexToRGB01("#fff")).toEqual([1, 1, 1]);
    const [r, g, b] = hexToRGB01("#48a8d8");   // 高空航班色
    expect(r).toBeCloseTo(0x48 / 255, 6);
    expect(g).toBeCloseTo(0xa8 / 255, 6);
    expect(b).toBeCloseTo(0xd8 / 255, 6);
  });
});
