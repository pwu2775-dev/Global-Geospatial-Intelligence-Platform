/**
 * 天球背景层：程序化银河光带 + IAU 88 星座连线与名称。
 * 与 HYG 星点共用「以相机为中心、随相机距离缩放的天球」，方向为 J2000 赤道系，
 * 因此银河、星座与恒星三者位置严格一致。银河是按银道坐标生成的示意光带，不是巡天影像。
 */
import {
  Cartesian3, Color, EllipsoidGeometry, GeometryInstance, HorizontalOrigin, LabelCollection, LabelStyle,
  Material, MaterialAppearance, Matrix4, PolylineCollection, Primitive, VerticalOrigin, type Viewer,
} from "cesium";
import { ui } from "../../utils/fonts";

export const CONSTELLATION_URL = "/stars/constellations.json?v=1";
export interface ConstellationData {
  constellations: { id: string; zh: string; en: string; label: [number, number]; lines: number[][] }[];
}

const RAD = Math.PI / 180;

/**
 * 天球（星点 / 星座 / 银河）以相机为中心的半径。必须大于场景里任何可见目标到相机的距离：
 * 此前封顶 1e10（100 AU），镜头拉远到 100 AU 外时，背景球把远侧的行星轨道整段挡掉，
 * 只剩靠近镜头的半圈。现在始终在相机距离之外再留 2000 AU（覆盖塞德娜远日点）。
 */
export function skyRadius(cameraDistance: number): number {
  return Math.max(cameraDistance * 8, cameraDistance + 2e11);
}
/** 赤经赤纬（度）→ J2000 赤道系单位向量。 */
export function raDecToUnit(raDeg: number, decDeg: number): [number, number, number] {
  const ra = raDeg * RAD, dec = decDeg * RAD, c = Math.cos(dec);
  return [c * Math.cos(ra), c * Math.sin(ra), Math.sin(dec)];
}

// 银道坐标基（J2000）：北银极与银心方向。
const NGP = raDecToUnit(192.85948, 27.12825);
const GC = raDecToUnit(266.40499, -28.93617);

/** 给定赤道系方向，返回银纬（弧度）与到银心的角距（弧度）。 */
export function galacticOf(x: number, y: number, z: number): { b: number; toCenter: number } {
  const sinB = Math.max(-1, Math.min(1, x * NGP[0] + y * NGP[1] + z * NGP[2]));
  const cosC = Math.max(-1, Math.min(1, x * GC[0] + y * GC[1] + z * GC[2]));
  return { b: Math.asin(sinB), toCenter: Math.acos(cosC) };
}

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  return lerp(
    lerp(lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), sx), lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), sx), sy),
    lerp(lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), sx), lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), sx), sy),
    sz,
  );
}
const fbm = (x: number, y: number, z: number) =>
  0.5 * noise3(x, y, z) + 0.27 * noise3(x * 2.1, y * 2.1, z * 2.1) + 0.15 * noise3(x * 4.3, y * 4.3, z * 4.3) + 0.08 * noise3(x * 9.1, y * 9.1, z * 9.1);

/** 等距圆柱投影的银河纹理（与 EllipsoidGeometry 的 st 约定一致：u=经度、v=纬度，行 0 为北）。 */
export function milkyWayTexture(width = 768, height = 384): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const image = ctx.createImageData(width, height);
  const data = image.data;
  for (let py = 0; py < height; py++) {
    const lat = (0.5 - (py + 0.5) / height) * Math.PI;
    const cl = Math.cos(lat), z = Math.sin(lat);
    for (let px = 0; px < width; px++) {
      const lon = ((px + 0.5) / width - 0.5) * Math.PI * 2;
      const x = cl * Math.cos(lon), y = cl * Math.sin(lon);
      const { b, toCenter } = galacticOf(x, y, z);
      const toward = 0.5 + 0.5 * Math.cos(toCenter);
      const sigma = (7 + 9 * toward * toward) * RAD;
      const band = Math.exp(-(b * b) / (sigma * sigma));
      const bulge = Math.exp(-(toCenter * toCenter) / (0.3 * 0.3));
      const cloud = fbm(x * 5 + 11, y * 5 + 3, z * 5 + 7);
      const fine = fbm(x * 17 + 2, y * 17 + 9, z * 17 + 5);
      // 银道面上的尘埃暗带，只在朝银心的半边明显。
      const dust = Math.exp(-(b * b) / (0.035 * 0.035)) * toward * Math.max(0, fine * 1.8 - 0.5);
      let glow = band * (0.28 + 0.72 * toward * toward) * (0.35 + 1.1 * cloud) + bulge * 0.55 * (0.6 + 0.6 * cloud);
      glow = Math.max(0, glow * (1 - 0.75 * dust)) * 0.2 + (fine - 0.45) * 0.012;
      const warm = Math.min(1, bulge * 1.4 + toward * 0.35);
      const o = (py * width + px) * 4;
      data[o] = 3 + glow * (150 + 80 * warm);
      data[o + 1] = 7 + glow * (165 + 35 * warm);
      data[o + 2] = 17 + glow * (205 - 40 * warm);
      data[o + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export interface SkyControl {
  setMilkyWay(value: boolean): void;
  setConstellations(lines: boolean, labels: boolean): void;
  dispose(): void;
}

export function installSolarSky(viewer: Viewer, cameraDistance: () => number): SkyControl {
  const scene = viewer.scene;
  let alive = true;
  const controller = new AbortController();
  let wantLines = false, wantLabels = false, wantMilky = true;

  let milky: Primitive | null = null;
  const texture = milkyWayTexture();
  if (texture) {
    try {
      const appearance = new MaterialAppearance({
        material: new Material({ fabric: { type: "Image", uniforms: { image: texture } }, translucent: false }),
        flat: true, faceForward: false, translucent: false, closed: false,
        renderState: { cull: { enabled: false }, depthTest: { enabled: true }, depthMask: false },
      });
      milky = new Primitive({
        geometryInstances: new GeometryInstance({ geometry: new EllipsoidGeometry({ radii: new Cartesian3(1, 1, 1), vertexFormat: appearance.vertexFormat, stackPartitions: 48, slicePartitions: 96 }) }),
        appearance, asynchronous: false,
      });
      scene.primitives.add(milky);
      scene.primitives.lowerToBottom(milky);
    } catch { milky = null; }
  }

  const lines = scene.primitives.add(new PolylineCollection()) as PolylineCollection;
  const labels = scene.primitives.add(new LabelCollection()) as LabelCollection;
  lines.show = false; labels.show = false;
  const lineColor = Color.fromCssColorString("#7fa8e0").withAlpha(0.34);
  const labelColor = Color.fromCssColorString("#9db9e6").withAlpha(0.78);
  fetch(CONSTELLATION_URL, { signal: controller.signal })
    .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<ConstellationData>; })
    .then(data => {
      if (!alive || viewer.isDestroyed()) return;
      for (const item of data.constellations) {
        for (const seg of item.lines) {
          const positions: Cartesian3[] = [];
          for (let k = 0; k + 1 < seg.length; k += 2) {
            const [x, y, z] = raDecToUnit(seg[k], seg[k + 1]);
            positions.push(new Cartesian3(x * 0.985, y * 0.985, z * 0.985));
          }
          if (positions.length > 1) lines.add({ positions, width: 1, material: Material.fromType("Color", { color: lineColor }) });
        }
        const [x, y, z] = raDecToUnit(item.label[0], item.label[1]);
        labels.add({
          position: new Cartesian3(x * 0.98, y * 0.98, z * 0.98), text: item.zh, font: ui("500 12px"),
          fillColor: labelColor, outlineColor: Color.BLACK.withAlpha(0.6), outlineWidth: 2, style: LabelStyle.FILL_AND_OUTLINE,
          horizontalOrigin: HorizontalOrigin.CENTER, verticalOrigin: VerticalOrigin.CENTER,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
      }
      lines.show = wantLines; labels.show = wantLabels;
      scene.requestRender();
    })
    .catch(() => { /* 星座是装饰层：加载失败时保持隐藏，不打断场景 */ });

  const matrix = new Matrix4();
  const far = new Matrix4();
  const remove = scene.preRender.addEventListener(() => {
    const radius = skyRadius(cameraDistance());
    Matrix4.fromUniformScale(radius, matrix);
    Matrix4.setTranslation(matrix, scene.camera.positionWC, matrix);
    lines.modelMatrix = matrix;
    labels.modelMatrix = matrix;
    if (milky) {
      // 银河球略大于星点球，保证恒星与星座画在光带之上。
      Matrix4.fromUniformScale(radius * 1.06, far);
      Matrix4.setTranslation(far, scene.camera.positionWC, far);
      milky.modelMatrix = far;
      milky.show = wantMilky;
    }
  });
  return {
    setMilkyWay(value) { wantMilky = value; if (milky) milky.show = value; },
    setConstellations(showLines, showLabels) {
      wantLines = showLines; wantLabels = showLabels;
      lines.show = showLines && lines.length > 0;
      labels.show = showLabels && labels.length > 0;
    },
    dispose() {
      alive = false; controller.abort(); remove();
      if (viewer.isDestroyed()) return;
      scene.primitives.remove(lines); scene.primitives.remove(labels);
      if (milky) scene.primitives.remove(milky);
    },
  };
}
