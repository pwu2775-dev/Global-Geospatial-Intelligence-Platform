import { Cartesian3, DynamicAtmosphereLightingType, type Viewer } from 'cesium';
import { nearAtmosphereFor } from './atmosphere';
/** 相机高度达到该值（约大气层顶）才强制逐像素地面散射；低于它保持 Cesium 默认，避免远处地形变黑。 */
export const PER_FRAGMENT_MIN_HEIGHT = 100_000;
/** Cesium 的 globe.nightFadeOutDistance 默认值（米）。 */
const DEFAULT_NIGHT_FADE_OUT = 1e7;

/** Keep sky, terrain and model/fog scattering in the same lighting regime. */
export function installScatteringQuality(viewer: Viewer) {
  const { scene } = viewer;
  const sky = scene.skyAtmosphere;
  if (!sky) return () => {};   // 无天空大气（非标准场景）时不做散射，返回空清理
  const globe = scene.globe, common = scene.atmosphere;
  const perFragment = sky.perFragmentAtmosphere;
  const captureMie = (o: typeof sky | typeof globe) => ({ atmosphereMieCoefficient: o.atmosphereMieCoefficient, atmosphereMieScaleHeight: o.atmosphereMieScaleHeight, atmosphereMieAnisotropy: o.atmosphereMieAnisotropy });
  const oldSky = captureMie(sky), oldGround = captureMie(globe), oldFog = scene.fog.minimumBrightness, oldFogRenderable = scene.fog.renderable, oldNightOut = globe.nightFadeOutDistance;
  const oldCommon = { lightIntensity: common.lightIntensity, rayleighCoefficient: common.rayleighCoefficient, rayleighScaleHeight: common.rayleighScaleHeight,
    mieCoefficient: common.mieCoefficient, mieScaleHeight: common.mieScaleHeight, mieAnisotropy: common.mieAnisotropy, dynamicLighting: common.dynamicLighting,
    hueShift: common.hueShift, saturationShift: common.saturationShift, brightnessShift: common.brightnessShift };
  sky.perFragmentAtmosphere = true;
  scene.fog.minimumBrightness = .005;
  // Fog flips the globe fragment shader at its default 800 km maxHeight.
  // Keep terrain culling/SSE, but use ground scattering consistently on both sides.
  scene.fog.renderable = false;
  const vector = (current: Cartesian3, xyz: [number, number, number]) => current.x === xyz[0] && current.y === xyz[1] && current.z === xyz[2] ? current : new Cartesian3(...xyz);
  const update = () => {
    const p = nearAtmosphereFor(scene.camera.positionCartographic?.height ?? 0);
    // Cesium selects per-fragment terrain scattering when camera radius exceeds this public distance.
    // 高处（大气层之上）强制走逐像素散射：粗糙的逐顶点散射在整球视角会出现楔形色块。
    // 但相机在大气层里（飞行模拟 / 低空）时必须保持 Cesium 默认值（走逐顶点路径）：逐像素路径是为相机在大气外设计的，
    // 在大气内会把几十公里外的地形整片渲染成纯黑（远山背后一片黑，表现为一条平行于地平线的硬边）。
    const height = scene.camera.positionCartographic?.height ?? 0;
    globe.nightFadeOutDistance = height >= PER_FRAGMENT_MIN_HEIGHT ? globe.ellipsoid.minimumRadius * .99 : DEFAULT_NIGHT_FADE_OUT;
    for (const target of [sky, globe]) {
      target.atmosphereMieCoefficient = vector(target.atmosphereMieCoefficient, p.mieCoefficient);
      target.atmosphereMieScaleHeight = p.mieScaleHeight; target.atmosphereMieAnisotropy = p.mieAnisotropy;
    }
    common.lightIntensity = p.ground.atmosphereLightIntensity;
    common.rayleighCoefficient = vector(common.rayleighCoefficient, p.ground.atmosphereRayleighCoefficient);
    common.rayleighScaleHeight = p.ground.atmosphereRayleighScaleHeight;
    common.mieCoefficient = vector(common.mieCoefficient, p.mieCoefficient); common.mieScaleHeight = p.mieScaleHeight; common.mieAnisotropy = p.mieAnisotropy;
    common.hueShift = p.ground.atmosphereHueShift; common.saturationShift = p.ground.atmosphereSaturationShift; common.brightnessShift = p.ground.atmosphereBrightnessShift;
    common.dynamicLighting = !globe.enableLighting || !globe.dynamicAtmosphereLighting ? DynamicAtmosphereLightingType.NONE : globe.dynamicAtmosphereLightingFromSun ? DynamicAtmosphereLightingType.SUNLIGHT : DynamicAtmosphereLightingType.SCENE_LIGHT;
  };
  const remove = scene.preRender.addEventListener(update); update();
  return () => {
    remove(); if (viewer.isDestroyed()) return;
    sky.perFragmentAtmosphere = perFragment; Object.assign(sky, oldSky); Object.assign(globe, oldGround); globe.nightFadeOutDistance = oldNightOut; Object.assign(common, oldCommon); scene.fog.minimumBrightness = oldFog; scene.fog.renderable = oldFogRenderable; scene.requestRender();
  };
}
