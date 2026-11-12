/**
 * 全景下的贴图行星球：九大天体（含月球）在任何缩放下都是带真实贴图的球，而不是圆圈标记。
 *
 * - 视觉尺寸：真实半径放大到至少 minPx 像素（太阳系真实比例下行星在全景里不足 1 像素），
 *   同时按到母体距离封顶，避免内行星的放大球彼此、与太阳光晕重叠。镜头贴近后放大系数回到 1，即真实尺寸。
 * - 着色：自定义材质——朝日面随太阳方向的明暗与晨昏线，地球夜面是 NASA Black Marble 城市灯光，
 *   有大气的天体在边缘有菲涅耳辉光，另有一圈柔和光晕精灵。
 * - 土星环按同一放大系数缩放，并投影行星自身的影子。
 * 太阳在场景原点，所以每颗行星的「朝向太阳」就是位置向量取反。
 */
import {
  BillboardCollection, Cartesian3, Color, EllipsoidGeometry, GeometryInstance, Material, MaterialAppearance, Matrix3, Matrix4,
  Primitive, Quaternion, VerticalOrigin, type Billboard, type Viewer,
} from "cesium";
import { bodyRotation } from "./solarRotation";
import { createRingGeometry } from "./solarRing";
import { AXIAL_TILT_DEG, DAY_HOURS, RADIUS_KM, RING_TEXTURES, assetFileUrl, kmToUnits, programmaticPlanetTexture, programmaticRingTexture } from "./solarTextures";

export const PLANET_IDS = [199, 299, 399, 301, 499, 599, 699, 799, 899] as const;

interface Look { minPx: number; atmo?: string; atmoStrength: number; halo?: string }
const LOOK: Record<number, Look> = {
  199: { minPx: 4, atmoStrength: 0 },
  299: { minPx: 5, atmo: "#ffd9a0", atmoStrength: 0.7, halo: "#ffd9a0" },
  399: { minPx: 5.5, atmo: "#5aa8ff", atmoStrength: 1.0, halo: "#6cb2ff" },
  301: { minPx: 3, atmoStrength: 0 },
  499: { minPx: 4.5, atmo: "#ffb08a", atmoStrength: 0.3 },
  599: { minPx: 8, atmo: "#e8cfae", atmoStrength: 0.25 },
  699: { minPx: 7, atmo: "#efe0b0", atmoStrength: 0.25 },
  799: { minPx: 6, atmo: "#9fe3e8", atmoStrength: 0.7, halo: "#8fdde6" },
  899: { minPx: 6, atmo: "#6d8dff", atmoStrength: 0.7, halo: "#6d8dff" },
};

const FRAGMENT = `
czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec3 n = normalize(materialInput.normalEC);
  vec3 toSun = normalize(czm_viewRotation * sunDirWC);
  // positionToEyeEC 已经是「片元 → 相机」方向；之前多取了一次负号，球面正面的 n·toEye 恒 ≤ 0，
  // 边缘辉光在整个球盘上都是满值，行星整体被刷成一层白蓝色（「白化」）。
  vec3 toEye = normalize(materialInput.positionToEyeEC);
  float ndl = mix(dot(n, toSun), 1.0, flood);  // flood=1：泛光照明，全亮、无晨昏线与夜灯
  float day = smoothstep(-0.05, 0.22, ndl);
  vec3 albedo = texture(image, materialInput.st).rgb;
  vec3 lit = albedo * (0.025 + 0.975 * pow(max(ndl, 0.0), 0.62));
  vec3 city = texture(nightImage, materialInput.st).rgb * nightStrength;
  vec3 color = lit + city * (1.0 - day) * 1.15;
  float rim = pow(1.0 - max(dot(n, toEye), 0.0), 2.6);
  // atmoFade：相机贴近球面时整个可见面都接近掠射角，边缘辉光会把整颗星刷成一片白，贴近时淡出。
  color += atmoColor.rgb * rim * atmoStrength * atmoFade * (0.18 + 0.82 * smoothstep(-0.25, 0.4, ndl));
  material.diffuse = vec3(0.0);
  material.emission = color;
  material.alpha = 1.0;
  return material;
}`;

const RING_FRAGMENT = `
czm_material czm_getMaterial(czm_materialInput materialInput) {
  czm_material material = czm_getDefaultMaterial(materialInput);
  vec4 tex = texture(image, vec2(materialInput.st.s, 0.5));
  vec3 toSun = normalize(czm_viewRotation * sunDirWC);
  // 环面法线是局部 Z；两面都受光，背光面压暗
  vec3 n = normalize(czm_normal * vec3(0.0, 0.0, 1.0));
  float facing = abs(dot(n, toSun));
  material.diffuse = vec3(0.0);
  material.emission = tex.rgb * (0.16 + 0.84 * facing);
  material.alpha = tex.a * 0.95;
  return material;
}`;

/** Material 会深拷贝 fabric，canvas 元素不能被拷贝，统一转成 data URL。 */
const toUrl = (canvas: HTMLCanvasElement | null): string | null => (canvas ? canvas.toDataURL("image/png") : null);

let haloImage: string | null = null;
function haloUrl(): string {
  if (haloImage) return haloImage;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (!g) return "";
  // 光晕精灵的直径 = 3.4 倍球径，球盘占精灵半径的 1/3.4≈0.29：盘内必须全透明，
  // 否则精灵（它与球心同深度，会盖过球面）把整个球盘刷成一层白蓝色，球看起来像白化了。
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.27, "rgba(255,255,255,0)");
  grad.addColorStop(0.31, "rgba(255,255,255,0.5)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.16)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  haloImage = c.toDataURL("image/png");
  return haloImage;
}

export interface GlobalPlanetsOptions {
  positionOf: (id: number) => Cartesian3 | undefined;
  epochMs: () => number;
  selectedId: () => number;
  /** 泛光照明（全亮）开关；关闭时按太阳方向显示昼夜与晨昏线。 */
  flood?: () => boolean;
  /** 资产清单里存在的贴图文件名。 */
  textures: Set<string>;
}

interface Item {
  material: Material; id: number; radius: number; sphere: Primitive; ring?: Primitive; halo?: Billboard;
  sun: Cartesian3; tilt: Quaternion; dayMs: number; capParent: number | null; look: Look;
}

export function installGlobalPlanets(viewer: Viewer, options: GlobalPlanetsOptions) {
  const items: Item[] = [];
  const haloCollection = viewer.scene.primitives.add(new BillboardCollection({ scene: viewer.scene })) as BillboardCollection;
  const nightUrl = "/solar/textures/earth_night.jpg";

  for (const id of PLANET_IDS) {
    const look = LOOK[id];
    const dayFile = ({ 199: "mercury.jpg", 299: "venus.jpg", 399: "earth_day.jpg", 301: "moon.jpg", 499: "mars.jpg", 599: "jupiter.jpg", 699: "saturn.jpg", 799: "uranus.jpg", 899: "neptune.jpg" } as Record<number, string>)[id];
    const image = options.textures.has(dayFile) ? assetFileUrl(dayFile) : toUrl(programmaticPlanetTexture(id));
    const sun = new Cartesian3(1, 0, 0);
    const atmo = Color.fromCssColorString(look.atmo ?? "#ffffff");
    const material = new Material({
      fabric: {
        type: "GlobalPlanet",
        uniforms: {
          image: image ?? Material.DefaultImageId, nightImage: id === 399 ? nightUrl : Material.DefaultImageId, nightStrength: id === 399 ? 1 : 0,
          sunDirWC: sun, atmoColor: atmo, atmoStrength: look.atmoStrength, atmoFade: 1, flood: 0,
        },
        source: FRAGMENT,
      },
      translucent: false,
    });
    const appearance = new MaterialAppearance({ material, translucent: false, closed: true, flat: true, materialSupport: MaterialAppearance.MaterialSupport.TEXTURED });
    const sphere = new Primitive({
      geometryInstances: new GeometryInstance({ geometry: new EllipsoidGeometry({ radii: new Cartesian3(1, 1, 1), stackPartitions: 48, slicePartitions: 96, vertexFormat: appearance.vertexFormat }) }),
      appearance, asynchronous: false, modelMatrix: Matrix4.fromScale(new Cartesian3(1e-6, 1e-6, 1e-6)), show: false,
      // 包围球随 modelMatrix 的缩放自动放大；这里不额外指定，避免裁剪错误。
    });
    viewer.scene.primitives.add(sphere);

    let ring: Primitive | undefined;
    if (id === 699) {
      const ringFile = RING_TEXTURES[699];
      const ringImage = options.textures.has(ringFile) ? assetFileUrl(ringFile) : toUrl(programmaticRingTexture());
      const ringMaterial = new Material({
        fabric: { type: "GlobalPlanetRing", uniforms: { image: ringImage ?? Material.DefaultImageId, sunDirWC: sun }, source: RING_FRAGMENT },
        translucent: true,
      });
      const ringAppearance = new MaterialAppearance({ material: ringMaterial, translucent: true, flat: true, closed: false, materialSupport: MaterialAppearance.MaterialSupport.TEXTURED, renderState: { cull: { enabled: false } } });
      ring = new Primitive({ geometryInstances: new GeometryInstance({ geometry: createRingGeometry(1.24, 2.27) }), appearance: ringAppearance, asynchronous: false, modelMatrix: Matrix4.fromScale(new Cartesian3(1e-6, 1e-6, 1e-6)), show: false });
      viewer.scene.primitives.add(ring);
    }
    const halo = look.halo ? haloCollection.add({ position: Cartesian3.ZERO, image: haloUrl(), color: Color.fromCssColorString(look.halo).withAlpha(0.55), sizeInMeters: true, width: 1, height: 1, verticalOrigin: VerticalOrigin.CENTER, show: false, disableDepthTestDistance: 0 }) : undefined;
    items.push({
      id, material, radius: kmToUnits(RADIUS_KM[id]), sphere, ring, halo, sun,
      tilt: Quaternion.fromAxisAngle(Cartesian3.UNIT_X, ((AXIAL_TILT_DEG[id] ?? 0) * Math.PI) / 180),
      dayMs: (DAY_HOURS[id] ?? 24) * 3_600_000, capParent: id === 301 ? 399 : id === 399 ? null : 10, look,
    });
  }

  const scratchM3 = new Matrix3();
  const scratchPos = new Cartesian3();
  const frame = () => {
    if (viewer.isDestroyed()) return;
    const camera = viewer.camera;
    const canvas = viewer.scene.canvas;
    const frustum = camera.frustum as { fovy?: number };
    const fovy = frustum.fovy ?? 1;
    const pxPerRad = (canvas.clientHeight / 2) / Math.tan(fovy / 2);
    const moonPos = options.positionOf(301), earthPos = options.positionOf(399);
    const epoch = options.epochMs();
    for (const item of items) {
      const pos = options.positionOf(item.id);
      if (!pos) { item.sphere.show = false; if (item.ring) item.ring.show = false; if (item.halo) item.halo.show = false; continue; }
      const dist = Cartesian3.distance(camera.positionWC, pos);
      let radius = Math.max(item.radius, (item.look.minPx * dist) / pxPerRad);
      // 封顶：太阳 / 母行星距离的一小部分；地球按到月球的距离，避免放大的地球吞掉月球。
      const parent = item.capParent === 10 ? Cartesian3.ZERO : item.capParent === 399 ? earthPos : undefined;
      let cap = parent ? Cartesian3.distance(pos, parent) * 0.16 : Number.POSITIVE_INFINITY;
      if (item.id === 399 && moonPos) cap = Cartesian3.distance(pos, moonPos) * 0.3;
      radius = Math.max(item.radius, Math.min(radius, cap));
      // 九大天体不再有单独的近景球：全景着色器在任何缩放下都负责（含昼夜、夜灯、环），避免两套光照互相不一致。
      const takenOver = false;
      item.sphere.show = !takenOver;
      (item.material.uniforms as { flood: number }).flood = options.flood?.() ? 1 : 0;
      (item.material.uniforms as { atmoFade: number }).atmoFade = Math.min(1, Math.max(0, (dist / radius - 1.05) / 1.2));
      // 自转姿态：IAU 极轴赤经赤纬 + 本初子午线 W（地球为 ERA），场景是 ICRF 赤道系。
      bodyRotation(item.id, epoch, scratchM3);
      // Cesium 的 EllipsoidGeometry 把贴图 u=0 放在 +X（0° 经线），而全球等距圆柱贴图的 u=0 是 −180° 经线：
      // 不修正的话贴图整体转了 180°（太阳照在地球西经 54° 时亮的却是东亚）。右乘 Rz(180°) = 翻转前两列的符号。
      const scaled = Matrix3.multiplyByScale(scratchM3, new Cartesian3(-radius, -radius, radius), new Matrix3());
      Matrix4.fromRotationTranslation(scaled, pos, item.sphere.modelMatrix);
      // 朝向太阳的方向（太阳在原点）
      Cartesian3.negate(Cartesian3.normalize(pos, scratchPos), item.sun);
      // ⚠️ Material 构造时把 fabric 深拷贝了一份：只改 item.sun 这个原始对象，着色器里的 sunDirWC 永远停在初值 (1,0,0)，
      // 昼夜分界线就成了「写死」的。必须每帧把当前方向写回材质自己的 uniforms。
      (item.material.uniforms as { sunDirWC: Cartesian3 }).sunDirWC = item.sun;
      if (item.ring) (item.ring.appearance as MaterialAppearance).material.uniforms.sunDirWC = item.sun;
      if (item.ring) {
        item.ring.show = true;
        Matrix4.fromRotationTranslation(scaled, pos, item.ring.modelMatrix);
      }
      if (item.halo) {
        item.halo.show = !takenOver;
        item.halo.position = pos;
        const size = radius * 3.4;
        item.halo.width = size; item.halo.height = size;
      }
    }
  };
  const remove = viewer.scene.preRender.addEventListener(frame);
  return {
    dispose() {
      remove();
      if (viewer.isDestroyed()) return;
      for (const item of items) { viewer.scene.primitives.remove(item.sphere); if (item.ring) viewer.scene.primitives.remove(item.ring); }
      viewer.scene.primitives.remove(haloCollection);
    },
  };
}

