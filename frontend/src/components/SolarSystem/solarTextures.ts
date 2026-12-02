/**
 * P4 近景视觉资产：真实贴图优先（用户放入 backend/data/local/solar/textures/），
 * 缺失时用 canvas 程序化生成默认纹理，两层都失败再退回纯色。
 * 比例约定：1 AU = SCALE(1e8) 场景单位 → 1 km = 1e8 / AU_KM 场景单位。
 */
import apiClient from "../../api/client";
import { isDemo } from "../../demo";
import { textOf } from "../../i18n/catalog";

import { currentLanguage } from "../../i18n/store";

import { P6C_SOLAR_DATA } from "../../i18n/catalogs/p6cSolarData";


const AU_KM = 149_597_870.7;
export const kmToUnits = (km: number) => (km * 100_000_000) / AU_KM;

/** 资产清单中的文件名 → 前端可用的 URL（走后端白名单端点）。 */
export function assetFileUrl(name: string): string {
  // 在线演示没有后端：贴图随站点发布在 /solar/textures/（scripts/demo/assets/solar-textures，构建时拷入）
  if (isDemo) return `/solar/textures/${encodeURIComponent(name)}`;
  const base = (apiClient.defaults?.baseURL as string | undefined) ?? "/api/v1";
  return `${base.replace(/\/$/, "")}/space/solar-system/assets-file?name=${encodeURIComponent(name)}`;
}

/** 行星贴图映射：key = DE440 center id，value = 资产清单里的文件名。 */
export const BODY_TEXTURES: Record<number, { day: string; night?: string }> = {
  199: { day: "mercury.jpg" },
  299: { day: "venus.jpg" },
  399: { day: "earth_day.jpg", night: "earth_night.jpg" },
  301: { day: "moon.jpg" },
  499: { day: "mars.jpg" },
  599: { day: "jupiter.jpg" },
  699: { day: "saturn.jpg" },
  799: { day: "uranus.jpg" },
  899: { day: "neptune.jpg" },
};

/**
 * 航天器 glTF 模型（随前端发布，public/solar/models/），全部来自官方开放资源：
 * - nasa3d：NASA 3D Resources（NASA 声明免费、无版权，按 NASA 媒体使用指南：不暗示背书、不用 NASA 标志）；
 * - eyes：NASA Eyes on the Solar System 静态资产（JPL 制作，按 JPL 图像使用政策署名 Courtesy NASA/JPL-Caltech）。
 * 贝皮可伦坡号与太阳轨道器的 ESA SciFleet 模型受 ESA 标准许可（通常仅限非商用）约束，不随仓库发布，
 * 这两台航天器显示圆圈标记；可用 backend/scripts/build_esa_pbr.py 自行从 SciFleet 下载重建，本地自用。
 * 全部经 gltf-transform 做 Draco 压缩、贴图缩到 1024 px。scale 把模型单位换算成米，
 * size 是换算后的最大外廓（米），决定镜头贴近距离与标记隐藏距离。
 */
export type ModelSource = "nasa3d" | "eyes";
export interface CraftModel { file: string; scale: number; size: number; source: ModelSource }
const model = (file: string, source: ModelSource, size: number, scale = 1): CraftModel => ({ file, scale, size, source });
export const MODEL_SOURCE_LABEL: Record<ModelSource, string> = {
  get nasa3d() { return textOf(currentLanguage(), P6C_SOLAR_DATA.solarTexturesPublicDomain, "p6cSolarData", "solarTexturesPublicDomain"); },
  eyes: "NASA Eyes on the Solar System · Courtesy NASA/JPL-Caltech",
};
export const CRAFT_MODELS: Record<number, CraftModel> = {
  [-31]: model("voyager.glb", "nasa3d", 17), [-32]: model("voyager.glb", "nasa3d", 17),
  [-23]: model("pioneer.glb", "nasa3d", 8.3), [-24]: model("pioneer.glb", "nasa3d", 8.3),
  [-96]: model("parker.glb", "nasa3d", 3.3, 0.5), [-170]: model("jwst.glb", "nasa3d", 21),
  [-64]: model("osirisrex.glb", "nasa3d", 8.7, 0.25),
  [-61]: model("juno.glb", "eyes", 18.5), [-98]: model("new_horizons.glb", "eyes", 3),
  [-255]: model("psyche.glb", "eyes", 24.7), [-49]: model("lucy.glb", "eyes", 15.6),
  [-28]: model("juice.glb", "eyes", 27), [-159]: model("europa_clipper.glb", "eyes", 30.5),
  [-211]: model("roman.glb", "eyes", 13.4),
};
/** 行星周围的人造天体用合成的负数 id（避免与 Horizons 航天器、根数天体冲突）。 */
export const earthSatId = (norad: number) => -(9_000_000 + norad);
export const planetOrbiterId = (craftId: number) => -8_000_000 + craftId;
/** Eyes 模型文件 → 外廓（米，来自模型包围盒）。 */
const EYES_SIZE: Record<string, number> = {
  iss: 112, hubble: 16.7, chandra: 19.5, tess: 7.4, nustar: 22.9, ixpe: 5.2, sdo: 6.9, terra: 13.1, aqua: 17.8, aura: 18.7,
  landsat8: 10.9, landsat9: 17.5, npp: 9, noaa20: 11.2, gpm: 13.5, swot: 14.3, icesat2: 7.3, sentinel6: 5.1,
  lro: 5.5, mro: 13.2, maven: 13.1, odyssey: 8.2, mars_express: 48.4, tgo: 17.5, danuri: 6.3, capstone: 1.4,
  soho: 9.4, dscovr: 6.1, wind: 71.2, ace: 7.4, imap: 5.3, euclid: 5,
};
/** 注册一个 Eyes 模型到某个 id；模型文件不在表里时保持无模型（默认标记）。 */
export function registerEyesModel(id: number, key: string | null | undefined): void {
  if (key && EYES_SIZE[key] && !CRAFT_MODELS[id]) CRAFT_MODELS[id] = model(`${key}.glb`, "eyes", EYES_SIZE[key]);
}
/** 行星轨道器（Horizons id → 模型）与日地 L1/L2 航天器。 */
const PLANET_ORBITER_MODELS: Record<number, string> = { [-85]: "lro", [-74]: "mro", [-202]: "maven", [-53]: "odyssey", [-41]: "mars_express", [-143]: "tgo", [-155]: "danuri", [-1176]: "capstone" };
for (const [craft, key] of Object.entries(PLANET_ORBITER_MODELS)) registerEyesModel(planetOrbiterId(Number(craft)), key);
for (const [id, key] of Object.entries({ [-21]: "soho", [-78]: "dscovr", [-8]: "wind", [-92]: "ace", [-43]: "imap", [-680]: "euclid" })) registerEyesModel(Number(id), key);
export const craftModelUrl = (m: CraftModel) => `/solar/models/${m.file}?v=4`;
/** 米 → 场景单位。 */
export const metersToUnits = (m: number) => kmToUnits(m / 1000);

/** 土星环贴图（透明 PNG，径向条带）。 */
export const RING_TEXTURES: Record<number, string> = { 699: "saturn_ring.png" };

/** 轴倾角（度，IAU 公开常量，四舍五入）：自转轴相对轨道面的倾角。 */
export const AXIAL_TILT_DEG: Record<number, number> = {
  199: 0.03, 299: 177.4, 399: 23.4, 301: 6.7, 499: 25.2,
  599: 3.1, 699: 26.7, 799: 97.8, 899: 28.3,
};

/** 真实半径（km，NASA Planetary Fact Sheet）：近景球与聚焦距离使用。 */
export const RADIUS_KM: Record<number, number> = {
  199: 2439.7, 299: 6051.8, 399: 6371.0, 301: 1737.4, 499: 3389.5,
  599: 69911, 699: 58232, 799: 25362, 899: 24622,
};

/** 自转周期（小时，NASA Planetary Fact Sheet）：近景自转动画使用。 */
export const DAY_HOURS: Record<number, number> = {
  199: 1407.6, 299: 5832.5, 399: 23.93, 301: 655.7, 499: 24.62,
  599: 9.93, 699: 10.66, 799: 17.24, 899: 16.11,
};

/** 程序化行星纹理：岩质 = 渐变底 + 噪点斑，气态 = 横向云带。
 * 返回 canvas 元素（Cesium ImageMaterialProperty / Material.uniforms.image 均直接支持），
 * canvas 不可用（测试环境）返回 null，前端降级纯色。 */
export function programmaticPlanetTexture(id: number): HTMLCanvasElement | null {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return null;
  canvas.width = 512; canvas.height = 256;
  const gas = id === 599 || id === 699 || id === 799 || id === 899 || id === 299;
  if (gas) {
    const bands: Record<number, string[]> = {
      299: ["#e8c98a", "#d4a45f", "#eccf9a", "#c99a55"],
      599: ["#d8b98c", "#a8714e", "#e6d3b0", "#8f5a3d", "#d9c39a", "#b07c52"],
      699: ["#e6d5a8", "#c9b27c", "#d9c68f", "#b39b66"],
      799: ["#9adfe3", "#7ec9d4", "#a8e6e8", "#8bd2d9"],
      899: ["#4a72c8", "#3a5fb0", "#5b83d6", "#2f4c9e"],
    };
    const palette = bands[id] ?? ["#c8c8c8", "#b0b0b0"];
    const bandHeight = canvas.height / palette.length;
    palette.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, i * bandHeight, canvas.width, bandHeight + 1);
    });
    ctx.globalAlpha = 0.25;
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
      const y = Math.random() * canvas.height;
      ctx.fillRect(Math.random() * canvas.width, y, 30 + Math.random() * 90, 2 + Math.random() * 5);
    }
    ctx.globalAlpha = 1;
  } else {
    const base: Record<number, string> = {
      199: "#9a8f80", 399: "#2b6cb8", 301: "#b8b6b0", 499: "#c1552f",
    };
    ctx.fillStyle = base[id] ?? "#a8a8a8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // 极冠（地球/火星）
    if (id === 399 || id === 499) {
      ctx.fillStyle = id === 399 ? "#e8f2f8" : "#e8dcd2";
      ctx.fillRect(0, 0, canvas.width, 22);
      ctx.fillRect(0, canvas.height - 22, canvas.width, 22);
    }
    // 地表斑块
    ctx.globalAlpha = 0.5;
    const spot = id === 399 ? "#3e7c46" : id === 499 ? "#8f3a22" : "#7a7062";
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = spot;
      const r = 4 + Math.random() * 26;
      ctx.beginPath();
      ctx.ellipse(Math.random() * canvas.width, 24 + Math.random() * (canvas.height - 48), r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  return canvas;
}

/** 程序化土星环纹理（径向同心条带）。 */
export function programmaticRingTexture(): HTMLCanvasElement | null {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return null;
  canvas.width = 256; canvas.height = 8;
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
  gradient.addColorStop(0, "rgba(190,175,140,0.05)");
  gradient.addColorStop(0.18, "rgba(205,190,155,0.55)");
  gradient.addColorStop(0.42, "rgba(225,212,180,0.75)");
  gradient.addColorStop(0.55, "rgba(120,105,80,0.25)");
  gradient.addColorStop(0.72, "rgba(215,200,165,0.7)");
  gradient.addColorStop(0.95, "rgba(200,185,150,0.4)");
  gradient.addColorStop(1, "rgba(190,175,140,0.05)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 卫星 / 矮行星 / 小行星的示意质感：目录主色 + 明暗斑块与撞击坑。按 id 播种，每次生成一致。 */
export function programmaticRockTexture(color: string, seed: number): HTMLCanvasElement | null {
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return null;
  canvas.width = 512; canvas.height = 256;
  let state = (Math.abs(seed) * 2654435761) >>> 0 || 1;
  const random = () => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state / 4294967296; };
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // 低对比细颗粒：只给个质感，不画「陨坑」——没有真实影像的天体不应该看起来像有地貌细节。
  for (let i = 0; i < 2600; i++) {
    ctx.globalAlpha = 0.03 + random() * 0.07;
    ctx.fillStyle = random() < 0.5 ? "#000000" : "#ffffff";
    const r = 1 + random() * 3;
    ctx.beginPath();
    ctx.ellipse(random() * canvas.width, random() * canvas.height, r, r * (0.6 + random() * 0.4), random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return canvas;
}
