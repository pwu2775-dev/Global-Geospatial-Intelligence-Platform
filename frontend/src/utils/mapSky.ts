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

/**
 * 追加坑（2026-09-23）：上面 2026-09-22 那次修复只解决了"地形瓦片还在加载时"的雾感，
 * 用户之后反馈同一坐标**完全加载完成、idle 状态下**俯仰角超过 60° 依然有一大片
 * 蓝雾糊住画面——说明当时的诊断不完整，漏了一个和 sky 毫不相关的独立根因。
 *
 * 无头浏览器逐层排查：`map.setSky({...全部属性设为 0})` 雾感完全不变 → 排除 sky；
 * 关掉 `ggip-hillshade`/`ggip-hs-2d` 两个山体阴影图层雾感依然不变 → 排除 hillshade；
 * 打印当前样式发现真正原因——CARTO dark-matter 矢量底图自带的 `Background` 图层
 * `background-color` 是 `hsl(216, 37%, 24%)`，一个饱和度不低的蓝灰色。矢量瓦片
 * 在偏僻山区经常没有具体地物（landuse/landcover）面数据覆盖，露出的就是这块
 * "没数据"的原始 background 色；3D 地形 + 高俯仰角时，画面里"什么面状数据都没有、
 * 只剩 background 裸露"的比例随俯仰角陡增（地平线被地形抬远，能看到的裸露天际线
 * 范围也跟着变大），看起来就像一层怎么也散不去的蓝雾——和 sky/fog/atmosphere
 * 配置无关，是普通矢量图层的底色问题。
 *
 * 修法：不改第三方样式 JSON 本身（CARTO 的 style.json 是远程 URL，不归本项目管），
 * 每次样式加载完成后用 `map.setPaintProperty` 把找到的 background 图层强制改暗，
 * 与本项目暗色调主题一致——比 sky 简单，background 图层永远只有纯色一个值，
 * 不需要像 sky 那样按 zoom 插值衰减。
 *
 * 真实回归（2026-09-23 同日）：第一版不分俯仰角、只要是暗色矢量底图就永远改暗，
 * 结果在默认的低倍率全球视图（俯仰≈0，此时能看到的几乎全部陆地本来就是
 * background 图层本身——精细地物面数据只在放大到高倍率才渲染）整个地球被
 * 压成一片死黑，只剩国界线和图标——这是用户截图当场抓到的严重回归，
 * 比原来的"蓝雾"还难看。**这个底色问题只在高俯仰角贴近地形时才是 bug，
 * 俯仰角低/正常俯视时它就是 CARTO 暗色主题本来该有的深蓝背景，不该动。**
 * 改成按俯仰角有条件生效：>=55° 才改暗，降回来时用 `setPaintProperty(id, prop,
 * undefined)` 显式复位——MapLibre 对这个写法的约定是"清除覆盖、回退到样式表
 * 自带的原始值"，不需要自己缓存原色再手动还原。
 */
export const DARK_BASEMAP_BACKGROUND = "#05060a";
/** 和 GLOBE_SKY 的 fog 淡入阈值(pitch 60)对齐，略微提前 5° 让视觉切换不那么突兀。 */
export const BACKGROUND_DARKEN_PITCH = 55;

export function darkenStyleBackground(map: import("maplibre-gl").Map, pitch: number) {
  try {
    const layers = map.getStyle()?.layers;
    if (!layers) return;
    const wantDark = pitch >= BACKGROUND_DARKEN_PITCH;
    for (const l of layers) {
      if (l.type !== "background") continue;
      const current = map.getPaintProperty(l.id, "background-color");
      if (wantDark) {
        // 幂等：已经是目标色就跳过，避免轮询兜底每秒都重复触发一次不必要的重绘
        if (current !== DARK_BASEMAP_BACKGROUND) map.setPaintProperty(l.id, "background-color", DARK_BASEMAP_BACKGROUND);
      } else if (current === DARK_BASEMAP_BACKGROUND) {
        // 俯仰角降回来了：撤销覆盖，回退到样式表自带的原始背景色
        map.setPaintProperty(l.id, "background-color", undefined as any);
      }
    }
  } catch { /* 样式尚未就绪时 getStyle/setPaintProperty 可能抛错，styledata 会再触发一次 */ }
}
