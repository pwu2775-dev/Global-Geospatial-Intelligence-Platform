/** 火星沙尘叠加层：把画布整张贴成全球单片影像，叠在 Viking 底图之上、地名与着陆点实体之下。新图就绪后再替换旧图，换图时不闪。 */
import { ImageryLayer, Rectangle, SingleTileImageryProvider, type Viewer } from "cesium";

export interface DustLayerControl {
  show(canvas: HTMLCanvasElement | null): void;
  setAlpha(alpha: number): void;
  dispose(): void;
}

export function installDustLayer(viewer: Viewer, alpha = 0.85): DustLayerControl {
  let current: ImageryLayer | null = null;
  let token = 0, disposed = false, a = alpha;
  const dropCurrent = () => {
    if (current && !viewer.isDestroyed()) viewer.imageryLayers.remove(current, true);
    current = null;
  };
  return {
    show(canvas) {
      const mine = ++token;
      if (!canvas) { dropCurrent(); return; }
      const url = canvas.toDataURL("image/png");
      void SingleTileImageryProvider.fromUrl(url, { rectangle: Rectangle.fromDegrees(-180, -90, 180, 90) }).then(provider => {
        if (disposed || mine !== token || viewer.isDestroyed()) return;
        const layer = new ImageryLayer(provider, { alpha: a });
        viewer.imageryLayers.add(layer);
        const old = current;
        current = layer;
        if (old) viewer.imageryLayers.remove(old, true);
        viewer.scene.requestRender();
      }).catch(() => { /* 影像解码失败时保留旧图 */ });
    },
    setAlpha(next) {
      a = next;
      if (current) { current.alpha = next; if (!viewer.isDestroyed()) viewer.scene.requestRender(); }
    },
    dispose() { disposed = true; token++; dropCurrent(); },
  };
}
