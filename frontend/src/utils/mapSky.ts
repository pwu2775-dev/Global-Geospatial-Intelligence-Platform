/**
 * 地图天空/大气配置（MapView 构造器与每次 setStyle 都要带上——sky 属于样式，
 * 任何 setStyle 重建都会清掉它；靠事后 setSky 补偿会被 isStyleLoaded() 门饿死：
 * 栅格底图瓦片流式加载期间该门长期为 false，期间用户看到的是 MapLibre 内置
 * 默认大气，其地平线梯度在球面投影高倾角下有明显的水平条纹伪影
 * （2026-08-30 无头 Chrome 对照实验实锤：sky=null 必现，setSky 后消失）。
 *
 * 地面雾（2026-09-24 定稿，此前两次修错）：三维地形在俯仰角 60→70° 渐显的"迷雾"是
 * MapLibre terrain 片元着色器画的，只在非 globe 渲染（约 z12 以上 globe 已过渡为平面）生效：
 *   - `fog-ground-blend`：雾从哪里开始，0=地图中心、1=地平线（透视深度，非线性，0.5≈中心距离的两倍）
 *   - `horizon-fog-blend`：雾色从 fog-color 过渡到 horizon-color 的起点，同样 0=中心、1=地平线
 * **两者都是"越小雾越多"。** 09-22 那次误以为是"越小越淡"，在 z13 压到 0.02/0.05，等于让亮蓝
 * horizon-color 从画面中心起铺满上半屏；09-23 又因为"把 sky 全设为 0 雾不变"的无效对照实验
 * （0 恰恰是雾最浓）误判为底图 Background 图层的问题，加了按俯仰角硬切换的底色压暗补丁并引发
 * 两次回归。现已删除该补丁。
 *
 * 目标观感参照谷歌地球：近景与中景完全清晰，雾只在远处用平方曲线柔和出现，远山先融进
 * 深色 fog-color、最后一带才泛出暗蓝地平线光；horizon-color 同时是天空梯度的底色，
 * 地面雾与天空在地平线处取同一颜色，所以两者无缝衔接。高倍率下 horizon-color 收暗，
 * 低倍率保留从太空看地球时的亮蓝球缘辉光。
 */

export const GLOBE_SKY = {
  "sky-color": "#03060f",
  "sky-horizon-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 9, 0.5, 13, 0.6],
  "horizon-color": ["interpolate", ["linear"], ["zoom"], 0, "#4a90d8", 9, "#3a70ae", 13, "#1d3552"],
  "horizon-fog-blend": 0.85,
  "fog-color": ["interpolate", ["linear"], ["zoom"], 0, "#0a1c38", 13, "#0b1626"],
  "fog-ground-blend": 0.5,
  // 球缘亮蓝辉光，越靠近地表越淡；z13 起关闭（街景级不再要大气）
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1.0, 4, 0.7, 9, 0.12, 13, 0.0],
};

// 高级视效开启时的大气配置：更深邃的近黑天顶、更细腻的青蓝球缘渐晕（多一级插值台阶，
// 边缘辉光在低倍率时更饱和）——整体更接近真实大气散射的层次感；高倍率同样收暗。
export const GLOBE_SKY_ADVANCED = {
  "sky-color": "#020410",
  "sky-horizon-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.55, 9, 0.55, 13, 0.65],
  "horizon-color": ["interpolate", ["linear"], ["zoom"], 0, "#5fb0f0", 9, "#4280bf", 13, "#21405f"],
  "horizon-fog-blend": 0.85,
  "fog-color": ["interpolate", ["linear"], ["zoom"], 0, "#0c2748", 13, "#0c1a2c"],
  "fog-ground-blend": 0.5,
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
