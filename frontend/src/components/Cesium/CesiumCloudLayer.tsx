/**
 * Cesium 远景云层：地球上方 20 km 的一层只带云的透明外壳，相机拉远才显示、拉近按高度渐隐（对标谷歌地球）。
 * 数据与渐隐曲线见 utils/cesium/clouds。云图是灰度（亮度 = 云量），在着色器里转成透明度，
 * 并随太阳光照明暗（夜半球的云不会发白光）。
 *
 * 云图由我们自己先加载成 Image 再建材质：Cesium 的 Material 对加载失败的 uniform 图会退回 1×1 白图，
 * 那会把整个地球盖成白色，所以失败时干脆不建外壳（离线/源站不可用时只是没有云）。
 */

import "./cesiumBase";
import { useEffect } from "react";
import {
  EllipsoidSurfaceAppearance, GeometryInstance, Material, Primitive, Rectangle, RectangleGeometry, type Viewer,
} from "cesium";
import { useCesium } from "./CesiumContext";
import { useMapStore } from "../../store/mapStore";
import {
  CLOUD_REFRESH_MS, CLOUD_SHELL_HEIGHT_M, cloudImageUrl, cloudOpacity,
} from "../../utils/cesium/clouds";

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`云图加载失败：${url}`));
    img.src = url;
  });
}

const CLOUD_SOURCE = `
  czm_material czm_getMaterial(czm_materialInput materialInput) {
    czm_material material = czm_getDefaultMaterial(materialInput);
    float c = texture(image, materialInput.st).r;
    // 这是红外云图：晴空陆地近黑、海面中灰、云才是亮白（实测中位亮度 0.84，大半是云或海面灰），
    // 所以只有足够亮的才算云，阈值取 0.60–0.96（实测 0.50 起会把中纬度海面灰度也当成云，整个地球蒙一层白雾）
    // 实测中位亮度：50°N 0.81、70°N 0.92（冷地表在红外里也是亮的），所以阈值抬到 0.78–0.98，
    // 且纬度渐隐从 35° 就开始，免得高纬陆地整片蒙白（谷歌地球的云是零散的灰白色，不是一层雾）
    c = smoothstep(0.78, 0.98, c);
    float lat = abs((materialInput.st.t - 0.5) * 3.14159265);
    c *= 1.0 - smoothstep(0.61, 1.05, lat);
    // 云带一点灰蓝，不是纯白
    material.diffuse = vec3(0.92, 0.95, 1.0);
    material.alpha = c * opacity;
    return material;
  }
`;

export default function CesiumCloudLayer() {
  const viewer = useCesium();
  const on = useMapStore((s) => s.cesiumClouds);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    let cancelled = false;
    let shell: Primitive | null = null;
    let material: Material | null = null;
    let removePre: (() => void) | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;

    const build = (img: HTMLImageElement) => {
      material = new Material({
        fabric: { type: "GgipCloud", uniforms: { image: img, opacity: 0 }, source: CLOUD_SOURCE },
        translucent: true,
      });
      shell = new Primitive({
        geometryInstances: new GeometryInstance({
          geometry: new RectangleGeometry({
            rectangle: Rectangle.fromDegrees(-180, -90, 180, 90),
            height: CLOUD_SHELL_HEIGHT_M,
            granularity: 0.05,
            vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
          }),
        }),
        appearance: new EllipsoidSurfaceAppearance({ material, aboveGround: true, translucent: true }),
        asynchronous: false,
        show: false,
      });
      viewer.scene.primitives.add(shell);
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__ggipCloud = { shell, material };   // 调试句柄（仅开发）
      // 每帧按相机高度更新不透明度；完全透明时整个外壳隐藏，不占填充率
      removePre = viewer.scene.preRender.addEventListener(() => {
        if (!shell || !material || shell.isDestroyed()) return;
        const o = cloudOpacity(viewer.camera.positionCartographic?.height ?? 0);
        shell.show = o > 0.002;
        material.uniforms.opacity = o;
      });
      viewer.scene.requestRender();
    };

    loadImage(cloudImageUrl(Date.now())).then((img) => {
      if (cancelled || viewer.isDestroyed()) return;
      build(img);
      // 云图每 3 小时更新：到点换图（失败就保留旧图）
      timer = setInterval(() => {
        loadImage(cloudImageUrl(Date.now())).then((n) => {
          if (!cancelled && material && !viewer.isDestroyed()) { material.uniforms.image = n; viewer.scene.requestRender(); }
        }).catch(() => { /* 保留旧图 */ });
      }, CLOUD_REFRESH_MS);
    }).catch((e) => console.warn(e.message));

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      removePre?.();
      if (shell && !viewer.isDestroyed()) { viewer.scene.primitives.remove(shell); viewer.scene.requestRender(); }
    };
  }, [viewer, on]);

  return null;
}

export type { Viewer };
