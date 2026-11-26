import { fill, textOf } from "../i18n/catalog";
import { P6D_ANALYSIS_TEXT } from "../i18n/catalogs/p6dAnalysis";
import { currentLanguage } from "../i18n/store";
import type { Language } from "../i18n/types";
import type { LngLat } from "../store/plotStore";

export type MeasureKind = "distance" | "area" | "crowd" | "route" | "profile";
export interface PlotDraft { kind: "line" | "polygon"; coords: LngLat[]; label: string; color: string }

const toPts = (a: number[][]): LngLat[] => a.map((c) => [c[0], c[1]] as LngLat);

/** 把测量结果转成一个可入库的标绘草稿；点数不够或无结果返回 null。 */
export function measureToPlot(
  mode: string, vertices: number[][], route: { geometry: { coordinates: number[][] }; distance: number } | null,
  labelOf: { distance: string; area: string },
  lang: Language = currentLanguage(),
): PlotDraft | null {
  const tx = (id: string, values?: Record<string, string | number>): string => {
    const raw = textOf(lang, P6D_ANALYSIS_TEXT[id], "p6dAnalysis", id);
    return values ? fill(raw, values) : raw;
  };
  if (mode === "distance" || mode === "profile") {
    return vertices.length >= 2 ? { kind: "line", coords: toPts(vertices), label: mode === "distance" ? labelOf.distance : tx("profilePath"), color: "#44ff88" } : null;
  }
  if (mode === "area" || mode === "crowd") {
    return vertices.length >= 3 ? { kind: "polygon", coords: toPts(vertices), label: labelOf.area, color: "#44ff88" } : null;
  }
  if (mode === "route") {
    const c = route?.geometry.coordinates;
    return c && c.length >= 2 ? { kind: "line", coords: toPts(c), label: tx("routeLabel", { km: (route!.distance / 1000).toFixed(1) }), color: "#5ec8ff" } : null;
  }
  return null;
}
