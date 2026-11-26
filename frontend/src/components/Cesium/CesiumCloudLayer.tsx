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
import { textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_CESIUM_CONTROLS } from "../../i18n/catalogs/p6aCesiumControls";

function loadImage(url: string): Promise<HTMLImageElement> {
  const tx = (id: string, v?: Record<string, string | number>) => {
    const s = textOf(currentLanguage(), P6A_CESIUM_CONTROLS[id], "p6aCesiumControls", id);
    return v ? s.split("{{url}}").join(String(v.url)) : s;
  };
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.onload = img.onerror = null;
      img.src = "";
      reject(new Error(tx("cloudLoadTimeout")));
    }, 25_000);
    img.crossOrigin = "anonymous";
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new Error(tx("cloudLoadFailed", { url }))); };
    img.src = url;
  });
}

/**
 * 手工 mipmap 金字塔 4096 / 2048 / 1024 / 512（每级 2×2 平均）：Cesium 的 Material 贴图没有 mipmap，
 * 全球视角下一个屏幕像素对应十几个纹素，直接采样会走样成细碎的白点；而只用一张缩小图，大屏上地球直径近千像素时又会糊成一团
 * （实测两种都出现过）。着色器按屏幕空间导数选级并在相邻两级之间混合：地球大时用高清、小时用低级。
 * 缩小后的级别编码成 PNG 再重新加载成 Image（Material 会深拷贝 canvas，直接传 canvas 会报错）。
 */
async function buildPyramid(img: HTMLImageElement): Promise<HTMLImageElement[]> {
  const levels: HTMLImageElement[] = [img];
  let src: CanvasImageSource = img;
  let w = img.naturalWidth, h = img.naturalHeight;
  for (let i = 1; i < 4; i++) {
    w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, w, h);
    src = c;
    levels.push(await loadImage(c.toDataURL("image/png")));
  }
  return levels;
}

const PYRAMID_UNIFORMS = ["image0", "image1", "image2", "image3"] as const;

const CLOUD_SOURCE = `
  // 屏幕上一个像素对应多少个 4096 图的纹素 → 选金字塔级别（lod 0 = 4096）
  float cloudLod(vec2 st) {
    vec2 t = st * vec2(4096.0, 2048.0);
    return clamp(log2(max(1.0, max(length(dFdx(t)), length(dFdy(t))))), 0.0, 3.0);
  }
  float cloudTex(vec2 st, float lod) {
    float v = 0.0;
    v += texture(image0, st).r * max(0.0, 1.0 - abs(lod - 0.0));
    v += texture(image1, st).r * max(0.0, 1.0 - abs(lod - 1.0));
    v += texture(image2, st).r * max(0.0, 1.0 - abs(lod - 2.0));
    v += texture(image3, st).r * max(0.0, 1.0 - abs(lod - 3.0));
    return v;
  }
  float cloudAt(vec2 st, float lod) {
    // 5 点平均（半径约 1.5 个所选级别的纹素）：软化云缘，避免阈值化后的锯齿"泡沫"边
    vec2 r = 1.5 * exp2(lod) / vec2(4096.0, 2048.0);
    float v = cloudTex(st, lod) * 0.4
      + 0.15 * (cloudTex(st + vec2(r.x, 0.0), lod) + cloudTex(st - vec2(r.x, 0.0), lod)
              + cloudTex(st + vec2(0.0, r.y), lod) + cloudTex(st - vec2(0.0, r.y), lod));
    // 这是红外云图（冷地表在高纬也偏亮，50°N 中位 0.81、70°N 0.92）：宽区间的"厚度"而不是硬阈值——
    // 0.52 以下没有云，之后逐渐变厚；纬度渐隐 46°–72°
    float c = smoothstep(0.52, 0.99, v);
    float lat = abs((st.t - 0.5) * 3.14159265);
    return c * (1.0 - smoothstep(0.80, 1.26, lat));
  }
  czm_material czm_getMaterial(czm_materialInput materialInput) {
    czm_material material = czm_getDefaultMaterial(materialInput);
    vec2 st = materialInput.st;
    float c = cloudAt(st, cloudLod(st));
    // 与地表共用光源：现实模式为太阳，展示模式为相机左上方。
    float lit = dot(normalize(materialInput.normalEC), czm_lightDirectionEC);
    float day = mix(0.04, 1.0, smoothstep(-0.12, 0.3, lit));
    // 薄处偏灰蓝、厚处纯白；不透明度随厚度非线性增长，薄云半透明、风暴核心不透明（谷歌地球的云是连续的厚度渐变，不是一块块的"白团"）
    material.diffuse = mix(vec3(0.78, 0.84, 0.95), vec3(1.0), smoothstep(0.15, 0.85, c)) * day;
    material.alpha = pow(c, 1.25) * 1.05 * opacity;
    return material;
  }
`;

export default function CesiumCloudLayer() {
  const viewer = useCesium();
  const on = useMapStore((s) => s.cesiumClouds);

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !on) return;
    useMapStore.getState().setCesiumCloudStatus("loading");
    let cancelled = false;
    let shell: Primitive | null = null;
    let material: Material | null = null;
    let removePre: (() => void) | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const build = (levels: HTMLImageElement[]) => {
      material = new Material({
        fabric: { type: "GgipCloud", uniforms: { image0: Material.DefaultImageId, image1: Material.DefaultImageId, image2: Material.DefaultImageId, image3: Material.DefaultImageId, opacity: 0 }, source: CLOUD_SOURCE },
        translucent: true,
      });
      // Fabric clones its definition and cannot construct DOM image objects. Assign loaded images afterwards.
      PYRAMID_UNIFORMS.forEach((key, i) => { material!.uniforms[key] = levels[i]; });
      shell = new Primitive({
        geometryInstances: new GeometryInstance({
          geometry: new RectangleGeometry({
            rectangle: Rectangle.fromDegrees(-180, -90, 180, 90),
            height: CLOUD_SHELL_HEIGHT_M,
            granularity: 0.05,
            vertexFormat: EllipsoidSurfaceAppearance.VERTEX_FORMAT,
          }),
        }),
        // 材质已计算太阳/展示光照，flat 避免再经过 Phong 把夜云重复压暗。
        appearance: new EllipsoidSurfaceAppearance({ material, aboveGround: true, translucent: true, flat: true }),
        asynchronous: false,
        show: cloudOpacity(viewer.camera.positionCartographic?.height ?? 0) > 0.002,
      });
      viewer.scene.primitives.add(shell);
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__ggipCloud = { shell, material };   // 调试句柄（仅开发）
      // 每帧按相机高度更新不透明度；完全透明时整个外壳隐藏，不占填充率
      // preUpdate 在生成绘制指令前执行；preRender 太晚，会漏掉首帧或高度变化。
      removePre = viewer.scene.preUpdate.addEventListener(() => {
        if (!shell || !material || shell.isDestroyed()) return;
        const o = cloudOpacity(viewer.camera.positionCartographic?.height ?? 0);
        shell.show = o > 0.002;
        material.uniforms.opacity = o;
      });
      viewer.scene.requestRender();
    };

    const refresh = async () => {
      let delay = CLOUD_REFRESH_MS;
      try {
        const api = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/$/, "");
        const slot = Math.floor(Date.now() / CLOUD_REFRESH_MS);
        const img = await loadImage(`${api}/map/clouds?slot=${slot}`).catch(() => loadImage(cloudImageUrl(Date.now())));
        const levels = await buildPyramid(img);
        if (cancelled || viewer.isDestroyed()) return;
        if (!material) build(levels);
        else {
          PYRAMID_UNIFORMS.forEach((k, i) => { material!.uniforms[k] = levels[i]; });
          viewer.scene.requestRender();
        }
        useMapStore.getState().setCesiumCloudStatus("ready");
      } catch (e) {
        // 首次加载失败也会重试，不再一直无云直到重新进入工作区。
        delay = 60_000;
        if (!cancelled && !viewer.isDestroyed()) useMapStore.getState().setCesiumCloudStatus("error");
        console.warn(e instanceof Error ? e.message : e);
      }
      if (!cancelled && !viewer.isDestroyed()) timer = setTimeout(refresh, delay);
    };
    void refresh();

    return () => {
      cancelled = true;
      useMapStore.getState().setCesiumCloudStatus("idle");
      if (timer) clearTimeout(timer);
      removePre?.();
      if (shell && !viewer.isDestroyed()) { viewer.scene.primitives.remove(shell); viewer.scene.requestRender(); }
    };
  }, [viewer, on]);

  return null;
}

export type { Viewer };
