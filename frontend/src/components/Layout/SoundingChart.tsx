/**
 * 模式探空预报：整合数据获取 + 内联图表 + 浮窗放大（同 PointWeatherHistory.tsx 的结构，
 * 浮窗外壳复用 FloatingPanel）。图表本体是 SkewT.tsx；这里只管取数/loading/error/浮窗开关。
 */

import { useEffect, useState } from "react";
import { useCatalog, textOf } from "../../i18n/catalog";
import { currentLanguage } from "../../i18n/store";
import { P6A_LAYOUT } from "../../i18n/catalogs/p6aLayout";
import SkewT from "./SkewT";
import FloatingPanel, { makePanelGeom, PanelSampleMeta } from "./FloatingPanel";
import { fetchSounding, type SoundingResponse } from "../../api/weatherSounding";
import { dateLabelOf, hmLabelOf } from "../../utils/weatherTime";

function detailOf(err: any): string {
  return err?.response?.data?.detail || err?.message
    || textOf(currentLanguage(), P6A_LAYOUT.commonUnknownError, "p6aLayout", "commonUnknownError");
}

/** valid_time 是 timezone=auto 下该经纬度的本地时刻字符串（无时区后缀），不能过
 * new Date()——会被浏览器自身时区二次误判（同 weatherTime.ts 顶部注释的教训）。
 * 纯字符串切片格式化，没有就退回 generated_at（这个是真 UTC，Date() 能正常处理）。 */
function validTimeLabel(validTime: string | null, generatedAtIso: string): string {
  if (validTime && validTime.length >= 16) return `${dateLabelOf(validTime)} ${hmLabelOf(validTime)}`;
  try { return new Date(generatedAtIso).toLocaleString(); } catch { return generatedAtIso; }
}

const soundingGeom = makePanelGeom(620, 620);

export default function SoundingChart({ lat, lon, placeName }: { lat: number; lon: number; placeName?: string | null }) {
  const t = useCatalog(P6A_LAYOUT, "p6aLayout");
  const [data, setData] = useState<SoundingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [floatOpen, setFloatOpen] = useState(false);

  useEffect(() => {
    setData(null); setError(null); setLoading(true);
    const controller = new AbortController();
    const stillCurrent = () => !controller.signal.aborted;
    fetchSounding(lat, lon)
      .then((resp) => { if (stillCurrent()) { setData(resp); setLoading(false); } })
      .catch((err) => { if (stillCurrent()) { setError(detailOf(err)); setLoading(false); } });
    return () => controller.abort();
  }, [lat, lon]);

  if (loading) {
    return <div style={{ color: "var(--text-muted)", fontSize: 11 }}>{t("soundingLoading")}</div>;
  }
  if (error || !data) {
    return (
      <div role="alert" style={{ color: "var(--red)", fontSize: 11 }}>
        {t("soundingUnavailableNote", { note: error ?? t("commonNoData") })}
      </div>
    );
  }
  if (data.levels.length === 0 && !data.surface) {
    return (
      <div style={{ color: "var(--text-muted)", fontSize: 11 }}>
        {data.note ? t("soundingUnavailableNote", { note: data.note }) : t("soundingUnavailable")}
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 4 }}>
        <button type="button" aria-label={t("soundingFloatAria")} title={t("commonFloatEnlarge")}
          onClick={() => setFloatOpen(true)} style={{
            fontSize: 9, color: "var(--accent-hi, var(--text-2))", background: "transparent",
            border: "1px solid var(--border-2)", borderRadius: 3, padding: "2px 6px", cursor: "pointer",
            display: "flex", alignItems: "center", gap: 3,
          }}>
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 2 H2 V6 M10 2 H14 V6 M6 14 H2 V10 M10 14 H14 V10" /></svg>
          {t("commonFloatView")}
        </button>
      </div>
      <SkewT surface={data.surface} levels={data.levels} />
      {data.note && <div style={{ fontSize: 9.5, color: "var(--text-faint)", marginTop: 4 }}>{data.note}</div>}
      <div style={{ fontSize: 9, color: "var(--text-faint)", marginTop: 4 }}>
        {t("soundingSourceSuffix", { source: data.source_name })}
      </div>
      {floatOpen && (
        <FloatingPanel title={t("soundingPanelTitle")} ariaLabel={t("soundingPanelAria")} geom={soundingGeom} onClose={() => setFloatOpen(false)}
          meta={<PanelSampleMeta placeName={placeName ?? null} lat={lat} lon={lon} timeLabel={validTimeLabel(data.valid_time, data.generated_at)} timeCaption={t("soundingTimeCaption")} />}>
          {(size) => (
            <div>
              <SkewT surface={data.surface} levels={data.levels} fillHeight={size?.h ?? undefined} />
              {data.note && <div style={{ fontSize: 9.5, color: "var(--text-faint)", marginTop: 4 }}>{data.note}</div>}
            </div>
          )}
        </FloatingPanel>
      )}
    </div>
  );
}
