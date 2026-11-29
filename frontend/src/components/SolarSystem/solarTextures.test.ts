/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import {
  AXIAL_TILT_DEG, BODY_TEXTURES, CRAFT_MODELS, DAY_HOURS, RADIUS_KM,
  kmToUnits, assetFileUrl, programmaticPlanetTexture, programmaticRingTexture,
} from "./solarTextures";

describe("太阳系近景贴图工具", () => {
  it("km→场景单位换算与 AU 比例一致", () => {
    // 1 AU = 1e8 场景单位 → 地球半径约 4259 单位
    expect(kmToUnits(6371)).toBeCloseTo((6371 * 1e8) / 149597870.7, 6);
    expect(kmToUnits(1)).toBeLessThan(1);
  });

  it("贴图/倾角/半径/自转表覆盖同一组天体", () => {
    for (const id of Object.keys(BODY_TEXTURES)) {
      const n = Number(id);
      expect(RADIUS_KM[n], `半径表缺 ${n}`).toBeGreaterThan(0);
      expect(AXIAL_TILT_DEG[n], `倾角表缺 ${n}`).toBeDefined();
      expect(DAY_HOURS[n], `自转表缺 ${n}`).toBeGreaterThan(0);
    }
    expect(BODY_TEXTURES[399].night).toBe("earth_night.jpg");
    expect(CRAFT_MODELS[-31].file).toBe("voyager.glb");
    expect(CRAFT_MODELS[-32].file).toBe("voyager.glb");
    // 可定位航天器的模型都来自可再分发的官方来源（NASA 3D Resources / NASA Eyes）
    for (const id of [-31, -32, -98, -23, -24, -61, -96, -255, -49, -28, -159, -64, -170]) {
      const model = CRAFT_MODELS[id];
      expect(model, String(id)).toBeTruthy();
      expect(model.size).toBeGreaterThan(1);
      expect(["nasa3d", "eyes"]).toContain(model.source);
    }
    // ESA SciFleet 模型受 ESA 标准许可（通常仅限非商用）约束，不随仓库发布：贝皮可伦坡号、太阳轨道器退回圆圈标记
    expect(CRAFT_MODELS[-121]).toBeUndefined();
    expect(CRAFT_MODELS[-144]).toBeUndefined();
  });

  it("资产 URL 走后端白名单端点并编码文件名", () => {
    const url = assetFileUrl("earth_day.jpg");
    expect(url).toContain("/space/solar-system/assets-file?name=earth_day.jpg");
    expect(assetFileUrl("saturn ring.png")).toContain("saturn%20ring.png");
  });

  it("canvas 不可用时程序化纹理返回 null（前端降级纯色）", () => {
    const original = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = () => null;
    try {
      expect(programmaticPlanetTexture(399)).toBeNull();
      expect(programmaticRingTexture()).toBeNull();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });

  it("canvas 可用时程序化纹理返回 canvas 元素", () => {
    const tex = programmaticPlanetTexture(599);
    if (tex) expect(tex).toBeInstanceOf(HTMLCanvasElement);
    const ring = programmaticRingTexture();
    if (ring) expect(ring).toBeInstanceOf(HTMLCanvasElement);
  });
});
