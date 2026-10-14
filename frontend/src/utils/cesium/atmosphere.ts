/** 按相机高度调节大气；字段对应 Cesium 1.146 的 SkyAtmosphere 与 Globe 属性。 */
type V3 = [number, number, number];

interface SkyProfile {
  atmosphereLightIntensity: number;
  atmosphereRayleighCoefficient: V3;
  atmosphereRayleighScaleHeight: number;
  saturationShift: number;
  brightnessShift: number;
}

interface GroundProfile {
  atmosphereLightIntensity: number;
  atmosphereRayleighCoefficient: V3;
  atmosphereRayleighScaleHeight: number;
  atmosphereSaturationShift: number;
  atmosphereBrightnessShift: number;
  atmosphereHueShift: number;
}

export interface AtmosphereProfile { sky: SkyProfile; ground: GroundProfile }

// 谷歌地球实测剖面：远距离硬轮廓 + 内侧蓝色细亮边，低轨有地平线光带。
// 三个节点以对数高度插值；近地节点逐项保持 Cesium 1.146 默认值。
const ATMOSPHERE = {
  nearHeightM: 100_000, // 100 km 及以下保持 Cesium 默认，避免改变近地视角。
  middleHeightM: 4_000_000, // 4000 km 节点保留低轨斜视的蓝白地平线光带。
  farHeightM: 12_000_000, // 12000 km 及以上采用实测全球视角的硬轮廓剖面。
  near: {
    sky: {
      atmosphereLightIntensity: 50, // Cesium 天空大气默认光强。
      atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6], // Cesium 天空默认 RGB Rayleigh 系数。
      atmosphereRayleighScaleHeight: 10_000, // Cesium 天空默认尺度高度，单位米。
      saturationShift: 0, // Cesium 天空默认饱和度偏移。
      brightnessShift: 0, // Cesium 天空默认亮度偏移。
    },
    ground: {
      atmosphereLightIntensity: 10, // Cesium 地面大气默认光强。
      atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6], // Cesium 地面默认 RGB Rayleigh 系数。
      atmosphereRayleighScaleHeight: 10_000, // Cesium 地面默认尺度高度，单位米。
      atmosphereSaturationShift: 0, // Cesium 地面默认饱和度偏移。
      atmosphereBrightnessShift: 0, // Cesium 地面默认亮度偏移。
      atmosphereHueShift: 0, // Cesium 地面默认色相偏移。
    },
  },
  middle: {
    sky: {
      atmosphereLightIntensity: 140, // 页面实测低轨斜视光强，形成明显地平线光带。
      atmosphereRayleighCoefficient: [9.9e-6, 23.4e-6, 51.1e-6], // 页面实测默认 RGB 各乘 1.8，增强蓝白散射。
      atmosphereRayleighScaleHeight: 16_000, // 页面实测低轨光带宽度。
      saturationShift: 0.15, // 页面实测低轨天空饱和度偏移。
      brightnessShift: 0.1, // 页面实测低轨天空亮度偏移。
    },
    ground: {
      atmosphereLightIntensity: 10, // 保留 Cesium 默认地面光强，避免扩大外侧亮带。
      atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6], // 保留 Cesium 默认地面 RGB Rayleigh 系数。
      atmosphereRayleighScaleHeight: 10_000, // 保留 Cesium 默认地面尺度高度。
      atmosphereSaturationShift: 0.1, // 中景地面略增蓝色饱和度，衔接内侧亮边。
      atmosphereBrightnessShift: 0.02, // 中景内侧亮边仅轻微提亮。
      atmosphereHueShift: 0.04, // 中景向远景蓝色细边过渡的色相偏移。
    },
  },
  far: {
    sky: {
      atmosphereLightIntensity: 50, // 远景恢复 Cesium 默认天空光强，维持轮廓外纯黑。
      atmosphereRayleighCoefficient: [5.5e-6, 13e-6, 28.4e-6], // 远景恢复 Cesium 默认天空 RGB Rayleigh 系数。
      atmosphereRayleighScaleHeight: 10_000, // 远景恢复 Cesium 默认天空尺度高度。
      saturationShift: 0, // 远景恢复 Cesium 默认天空饱和度偏移。
      brightnessShift: 0, // 远景恢复 Cesium 默认天空亮度偏移。
    },
    ground: {
      atmosphereLightIntensity: 6, // 页面实测远景值，压低地面散射强度以呈现硬轮廓。
      atmosphereRayleighCoefficient: [4.5e-6, 11e-6, 38e-6], // 页面实测远景 RGB，形成轮廓内侧偏蓝细亮边。
      atmosphereRayleighScaleHeight: 10_000, // 保留 Cesium 默认地面尺度高度，控制细边宽度。
      atmosphereSaturationShift: 0.25, // 页面实测远景蓝边饱和度偏移。
      atmosphereBrightnessShift: 0, // 页面实测远景不额外提高亮度。
      atmosphereHueShift: 0.085, // 页面实测将青白内侧亮边推向蓝色。
    },
  },
} as const;

function mix(a: number, b: number, t: number): number { return a + (b - a) * t; }
function mix3(a: readonly [number, number, number], b: readonly [number, number, number], t: number): V3 {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

type NodeProfile = typeof ATMOSPHERE.near | typeof ATMOSPHERE.middle | typeof ATMOSPHERE.far;
function copy(profile: NodeProfile): AtmosphereProfile {
  return {
    sky: { ...profile.sky, atmosphereRayleighCoefficient: [...profile.sky.atmosphereRayleighCoefficient] },
    ground: { ...profile.ground, atmosphereRayleighCoefficient: [...profile.ground.atmosphereRayleighCoefficient] },
  };
}

function interpolate(a: AtmosphereProfile, b: AtmosphereProfile, t: number): AtmosphereProfile {
  return {
    sky: {
      atmosphereLightIntensity: mix(a.sky.atmosphereLightIntensity, b.sky.atmosphereLightIntensity, t),
      atmosphereRayleighCoefficient: mix3(a.sky.atmosphereRayleighCoefficient, b.sky.atmosphereRayleighCoefficient, t),
      atmosphereRayleighScaleHeight: mix(a.sky.atmosphereRayleighScaleHeight, b.sky.atmosphereRayleighScaleHeight, t),
      saturationShift: mix(a.sky.saturationShift, b.sky.saturationShift, t),
      brightnessShift: mix(a.sky.brightnessShift, b.sky.brightnessShift, t),
    },
    ground: {
      atmosphereLightIntensity: mix(a.ground.atmosphereLightIntensity, b.ground.atmosphereLightIntensity, t),
      atmosphereRayleighCoefficient: mix3(a.ground.atmosphereRayleighCoefficient, b.ground.atmosphereRayleighCoefficient, t),
      atmosphereRayleighScaleHeight: mix(a.ground.atmosphereRayleighScaleHeight, b.ground.atmosphereRayleighScaleHeight, t),
      atmosphereSaturationShift: mix(a.ground.atmosphereSaturationShift, b.ground.atmosphereSaturationShift, t),
      atmosphereBrightnessShift: mix(a.ground.atmosphereBrightnessShift, b.ground.atmosphereBrightnessShift, t),
      atmosphereHueShift: mix(a.ground.atmosphereHueShift, b.ground.atmosphereHueShift, t),
    },
  };
}

/** 每段按对数高度做 smoothstep，节点两侧斜率均为零。 */
export function atmosphereFor(heightM: number): AtmosphereProfile {
  if (!Number.isFinite(heightM) || heightM <= ATMOSPHERE.nearHeightM) return copy(ATMOSPHERE.near);
  if (heightM >= ATMOSPHERE.farHeightM) return copy(ATMOSPHERE.far);
  if (heightM === ATMOSPHERE.middleHeightM) return copy(ATMOSPHERE.middle);

  const lower = heightM < ATMOSPHERE.middleHeightM;
  const startHeight = lower ? ATMOSPHERE.nearHeightM : ATMOSPHERE.middleHeightM;
  const endHeight = lower ? ATMOSPHERE.middleHeightM : ATMOSPHERE.farHeightM;
  const a = copy(lower ? ATMOSPHERE.near : ATMOSPHERE.middle);
  const b = copy(lower ? ATMOSPHERE.middle : ATMOSPHERE.far);
  const x = Math.log(heightM / startHeight) / Math.log(endHeight / startHeight);
  const t = x * x * (3 - 2 * x);
  return interpolate(a, b, t);
}

/** Clear-air near-surface treatment shared by every Cesium view, not only flight. */
export function nearAtmosphereFor(heightM: number) {
  const original = atmosphereFor(heightM), h = Number.isFinite(heightM) ? Math.max(0, heightM) : 0;
  const x = Math.max(0, Math.min(1, (h - 20_000) / 80_000)), t = x * x * (3 - 2 * x);
  const clear: AtmosphereProfile = {
    sky: { ...original.sky, atmosphereRayleighCoefficient: [5.8e-6, 13.5e-6, 33.1e-6], atmosphereRayleighScaleHeight: 8000 },
    ground: { ...original.ground, atmosphereRayleighCoefficient: [5.8e-6, 13.5e-6, 33.1e-6], atmosphereRayleighScaleHeight: 8000 },
  };
  const profile = interpolate(clear, original, t);
  // Space views already have a sky limb. Suppress the second, additive ground shell,
  // whose tangent shadow produces a hard orange stripe across coarse globe tiles.
  const orbitX = Math.max(0, Math.min(1, (h - 100_000) / 500_000));
  const orbit = orbitX * orbitX * (3 - 2 * orbitX);
  profile.ground.atmosphereLightIntensity *= mix(1, .08, orbit);
  return { ...profile, nearWeight: 1 - t, mieCoefficient: mix3([4e-6, 4e-6, 4e-6], [21e-6, 21e-6, 21e-6], t), mieScaleHeight: mix(1200, 3200, t), mieAnisotropy: mix(.82, .9, t) };
}
