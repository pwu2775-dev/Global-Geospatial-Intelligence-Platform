/**
 * 地图天空/大气配置（MapView 构造器与每次 setStyle 都要带上——sky 属于样式，
 * 任何 setStyle 重建都会清掉它；靠事后 setSky 补偿会被 isStyleLoaded() 门饿死：
 * 栅格底图瓦片流式加载期间该门长期为 false，期间用户看到的是 MapLibre 内置
 * 默认大气，其地平线梯度在球面投影高倾角下有明显的水平条纹伪影
 * （2026-08-30 无头 Chrome 对照实验实锤：sky=null 必现，setSky 后消失）。
 *
 * 追加坑（2026-09-22）：放大到区域级(z13+)+俯仰角≥60°靠近地形时，画面会被大片
 * 亮蓝色雾气糊住、山体轮廓若隐若现——真实根因见 MapLibre 源码
 * `Sky.calculateFogBlendOpacity(pitch)`（pitch 60→70° 渐显满值）：地形瓦片流式
 * 加载期间，尚未铺好贴图/DEM 的地形网格区域会露出背后的 sky/fog 而不是留白，
 * 露出来的正是 `horizon-fog-blend`/`fog-ground-blend` 这两个此前只按常量取值、
 * 从不随 zoom 衰减的属性——街景级放大时这块本该只用于"从太空看地球"的大气雾
 * 反而最显眼。用无头浏览器实测确认：同一坐标同一加载进度下，把这两个属性和
 * `sky-horizon-blend` 一起接上 `atmosphere-blend` 已有的缩放曲线（z13 起趋近 0）
 * 后雾感显著变淡；瓦片加载完成(idle)后雾气本来就基本不可见，说明这本质是
 * "地形流式加载期间透出高倍率下不该出现的太空大气效果"，不是加载完成后仍存在
 * 的常驻 bug——修法是让这几个属性都在 z13 附近收敛到接近 0，和 atmosphere-blend
 * 保持一致的"街景级不再要大气"语义。
 */

export const GLOBE_SKY = {
  "sky-color": "#03060f",
  "sky-horizon-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 9, 0.3, 13, 0.05],
  "horizon-color": "#4a90d8",
  "horizon-fog-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.7, 9, 0.4, 13, 0.05],
  "fog-color": "#0a1c38",
  "fog-ground-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.12, 9, 0.1, 13, 0.02],
  // 球缘亮蓝辉光，越靠近地表越淡；z13 起关闭（街景级不再要大气）
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1.0, 4, 0.7, 9, 0.12, 13, 0.0],
};

// 高级视效开启时的大气配置：更深邃的近黑天顶、更细腻的青蓝球缘渐晕（多一级插值台阶，
// 边缘辉光在低倍率时更饱和），近地平线雾更蓝更透——整体更接近真实大气散射的层次感。
export const GLOBE_SKY_ADVANCED = {
  "sky-color": "#020410",
  "sky-horizon-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.55, 9, 0.32, 13, 0.05],
  "horizon-color": "#5fb0f0",
  "horizon-fog-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.75, 9, 0.42, 13, 0.05],
  "fog-color": "#0c2748",
  "fog-ground-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.1, 9, 0.08, 13, 0.02],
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
