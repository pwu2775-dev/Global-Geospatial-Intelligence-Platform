/** 太阳系场景的程序化视觉素材：canvas 纹理 + Cesium 泛光，零外部资源。 */
import { PostProcessStageLibrary, type PostProcessStageComposite, type Viewer } from "cesium";

let sunGlow: string | null = null;
let orbitMarker: string | null = null;

function texture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  draw(ctx);
  return canvas.toDataURL("image/png");
}

/** 太阳：中心亮核 → 金黄 → 完全透明的径向光晕，替代纯色大圆点。 */
export function sunGlowUrl(): string {
  if (sunGlow !== null) return sunGlow;
  sunGlow = texture(128, 128, ctx => {
    const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,240,0.95)");
    g.addColorStop(0.07, "rgba(255,231,158,0.72)");
    g.addColorStop(0.18, "rgba(255,190,88,0.30)");
    g.addColorStop(0.42, "rgba(255,156,52,0.09)");
    g.addColorStop(1, "rgba(255,140,40,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  return sunGlow;
}

/** 目标标记：细圆环（白色），由 billboard.color 染成天体颜色。引线改由标签偏移承担。 */
export function orbitMarkerUrl(): string {
  if (orbitMarker !== null) return orbitMarker;
  orbitMarker = texture(64, 64, ctx => {
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(32, 32, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath(); ctx.arc(32, 32, 2.2, 0, Math.PI * 2); ctx.fill();
  });
  return orbitMarker;
}

let selectedMarker: string | null = null;
/** 选中态：双环，仍由 billboard.color 染色。 */
export function selectedMarkerUrl(): string {
  if (selectedMarker !== null) return selectedMarker;
  selectedMarker = texture(64, 64, ctx => {
    ctx.strokeStyle = "rgba(255,255,255,0.98)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(32, 32, 11, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(32, 32, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.98)";
    ctx.beginPath(); ctx.arc(32, 32, 2.4, 0, Math.PI * 2); ctx.fill();
  });
  return selectedMarker;
}

export interface BloomControl {
  setEnabled(value: boolean): void;
  dispose(): void;
}

/** Cesium 1.146 的 createBloomStage 未写进 .d.ts，但构建产物中确实存在。
 *  这里做能力探测 + 全量兜底：不支持/失败时静默降级，绝不阻断三维场景。 */
export function installSolarBloom(viewer: Viewer, enabled: boolean): BloomControl {
  try {
    const factory = (PostProcessStageLibrary as unknown as {
      createBloomStage?: () => PostProcessStageComposite;
    }).createBloomStage;
    if (!factory) return { setEnabled() {}, dispose() {} };
    const stage = viewer.scene.postProcessStages.add(factory()) as PostProcessStageComposite;
    // 绝不压暗原图：createBloomStage 的 contrast/brightness 作用在输入纹理上，
    // 默认值（brightness=-0.3）与更负的值会把 1px 的细轨道线压成黑色。
    // 保持中性输入，只叠加模糊辉光；glowOnly=false 保留原始场景。
    stage.uniforms.contrast = 128;
    stage.uniforms.brightness = 0;
    stage.uniforms.glowOnly = false;
    stage.enabled = enabled;
    return {
      setEnabled(value: boolean) { stage.enabled = value; },
      dispose() {
        try { if (!viewer.isDestroyed()) viewer.scene.postProcessStages.remove(stage); } catch { /* 已随 Viewer 释放 */ }
      },
    };
  } catch {
    return { setEnabled() {}, dispose() {} };
  }
}
