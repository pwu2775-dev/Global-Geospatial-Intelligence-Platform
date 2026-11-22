import { expect, it, vi } from 'vitest';
import { Cartesian3, DynamicAtmosphereLightingType, Event } from 'cesium';
import { atmosphereFor, nearAtmosphereFor } from './atmosphere';
import { PER_FRAGMENT_MIN_HEIGHT, installScatteringQuality } from './sceneAtmosphere';
it('cleans near-air haze while retaining approved orbital profiles and continuous height transitions', () => {
  const near = nearAtmosphereFor(3000);
  expect(near.mieCoefficient[0]).toBe(4e-6); expect(near.sky.atmosphereRayleighScaleHeight).toBe(8000);
  for (const h of [100000, 4000000, 12000000]) {
    const p = nearAtmosphereFor(h); expect(p.sky).toEqual(atmosphereFor(h).sky);
    expect(p.ground.atmosphereLightIntensity).toBeLessThanOrEqual(atmosphereFor(h).ground.atmosphereLightIntensity);
  }
  expect(Math.abs(nearAtmosphereFor(20001).mieCoefficient[0] - nearAtmosphereFor(19999).mieCoefficient[0])).toBeLessThan(1e-10);
  expect(Math.abs(nearAtmosphereFor(100001).mieScaleHeight - nearAtmosphereFor(99999).mieScaleHeight)).toBeLessThan(.001);
});
it('synchronizes real/display/no-light modes and restores every owned setting', () => {
  const mie = () => ({ atmosphereMieCoefficient: new Cartesian3(21e-6, 21e-6, 21e-6), atmosphereMieScaleHeight: 3200, atmosphereMieAnisotropy: .9 });
  const sky = { ...mie(), perFragmentAtmosphere: false }, globe = { ...mie(), ellipsoid: { minimumRadius: 6356752 }, nightFadeOutDistance: 10000000, enableLighting: true, dynamicAtmosphereLighting: true, dynamicAtmosphereLightingFromSun: true };
  const atmosphere = { lightIntensity: 10, rayleighCoefficient: new Cartesian3(1, 2, 3), rayleighScaleHeight: 10000, mieCoefficient: new Cartesian3(21e-6, 21e-6, 21e-6), mieScaleHeight: 3200, mieAnisotropy: .9, dynamicLighting: 0, hueShift: 0, brightnessShift: 0, saturationShift: 0 };
  const scene = { skyAtmosphere: sky, globe, atmosphere, camera: { positionCartographic: { height: 3000 } }, fog: { minimumBrightness: .03, renderable: true }, preRender: new Event(), requestRender: vi.fn() };
  const dispose = installScatteringQuality({ scene, isDestroyed: () => false } as any);
  expect(sky.perFragmentAtmosphere).toBe(true); expect(atmosphere.dynamicLighting).toBe(DynamicAtmosphereLightingType.SUNLIGHT);
  globe.dynamicAtmosphereLightingFromSun = false; scene.preRender.raiseEvent(); expect(atmosphere.dynamicLighting).toBe(DynamicAtmosphereLightingType.SCENE_LIGHT);
  globe.enableLighting = false; scene.preRender.raiseEvent(); expect(atmosphere.dynamicLighting).toBe(DynamicAtmosphereLightingType.NONE);
  // 相机在大气层内（3 km）：保持 Cesium 默认，逐像素地面散射会把几十公里外的地形渲染成纯黑
  expect(globe.nightFadeOutDistance).toBe(10000000);
  scene.camera.positionCartographic.height = PER_FRAGMENT_MIN_HEIGHT - 1; scene.preRender.raiseEvent(); expect(globe.nightFadeOutDistance).toBe(10000000);
  // 大气层之上：强制逐像素散射（nightFadeOutDistance 小于地球半径），避免整球视角的楔形色块
  scene.camera.positionCartographic.height = PER_FRAGMENT_MIN_HEIGHT; scene.preRender.raiseEvent(); expect(globe.nightFadeOutDistance).toBeLessThan(6356752);
  scene.camera.positionCartographic.height = 4000000; scene.preRender.raiseEvent(); expect(globe.nightFadeOutDistance).toBeLessThan(6356752);
  scene.camera.positionCartographic.height = 1500; scene.preRender.raiseEvent(); expect(globe.nightFadeOutDistance).toBe(10000000);
  expect(scene.fog.renderable).toBe(false);
  for (const h of [710000, 799999, 800001, 1052000]) {
    scene.camera.positionCartographic.height = h; scene.preRender.raiseEvent();
    expect(scene.fog.renderable).toBe(false); expect(globe.nightFadeOutDistance).toBeLessThan(6356752);
  }
  dispose(); expect(scene.fog.renderable).toBe(true); expect(globe.nightFadeOutDistance).toBe(10000000); expect(sky.perFragmentAtmosphere).toBe(false); expect(scene.fog.minimumBrightness).toBe(.03); expect(atmosphere.rayleighCoefficient).toEqual(new Cartesian3(1, 2, 3)); expect(sky.atmosphereMieScaleHeight).toBe(3200);
});
