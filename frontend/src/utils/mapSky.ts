/**
 * 地图天空/大气配置（MapView 构造器与每次 setStyle 都要带上——sky 属于样式，
 * 任何 setStyle 重建都会清掉它；靠事后 setSky 补偿会被 isStyleLoaded() 门饿死：
 * 栅格底图瓦片流式加载期间该门长期为 false，期间用户看到的是 MapLibre 内置
 * 默认大气，其地平线梯度在球面投影高倾角下有明显的水平条纹伪影
 * （2026-08-30 无头 Chrome 对照实验实锤：sky=null 必现，setSky 后消失）。
 */

export const GLOBE_SKY = {
  "sky-color": "#03060f",
  "sky-horizon-blend": 0.5,
  "horizon-color": "#4a90d8",
  "horizon-fog-blend": 0.7,
  "fog-color": "#0a1c38",
  "fog-ground-blend": 0.12,
  // 球缘亮蓝辉光，越靠近地表越淡；z13 起关闭（街景级不再要大气）
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1.0, 4, 0.7, 9, 0.12, 13, 0.0],
};

// 高级视效开启时的大气配置：更深邃的近黑天顶、更细腻的青蓝球缘渐晕（多一级插值台阶，
// 边缘辉光在低倍率时更饱和），近地平线雾更蓝更透——整体更接近真实大气散射的层次感。
export const GLOBE_SKY_ADVANCED = {
  "sky-color": "#020410",
  "sky-horizon-blend": 0.55,
  "horizon-color": "#5fb0f0",
  "horizon-fog-blend": 0.75,
  "fog-color": "#0c2748",
  "fog-ground-blend": 0.1,
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1.0, 2, 0.92, 4, 0.75, 7, 0.35, 9, 0.12, 13, 0.0],
};

// 平面模式：深色天空，避免俯仰时出现浅蓝天空带（与暗色主题冲突）
export const FLAT_SKY = {
  "sky-color": "#0a0a0f",
  "horizon-color": "#0a0a0f",
  "fog-color": "#0a0a0f",
  "atmosphere-blend": 0,
};

export const skyForProjection = (projection: "mercator" | "globe", advanced = false) =>
  projection === "globe" ? (advanced ? GLOBE_SKY_ADVANCED : GLOBE_SKY) : FLAT_SKY;
