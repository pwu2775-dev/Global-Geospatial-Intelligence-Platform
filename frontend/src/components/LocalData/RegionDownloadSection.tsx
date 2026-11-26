/**
 * 「按区域下载」区块：用**地名搜索**或**地图框选**确定一个选区，把该区域的
 * 行政区划/路网/高程取到本地，落到下面的「区域数据」分组统一管理（体量/范围/时间/
 * 记录数、检查更新、重新生成、删除）。
 *
 * 选区直接复用既有的 `regionExportStore`——它已经承载了「区域数据导出」的矩形/
 * 多边形框选，这里只做读取与触发，不另造一套画选区的交互。
 *
 * 跨度上限 3° 与后端 `/osint/overpass`、`/osint/elevation-grid` 一致：超限时
 * 直接拦住并说明原因，而不是让用户点了之后收到一个 400。
 */
import { useState, type CSSProperties } from "react";
import apiClient from "../../api/client";
import { useLocalDataStore, type RegionRequest } from "../../store/localDataStore";
import { useRegionExportStore } from "../../store/regionExportStore";
import { roadDetailNote } from "../../utils/regionRoads";
import { useI18n } from "../../i18n";
import { useCatalog } from "../../i18n/catalog";
import { REGION_UI } from "../../i18n/catalogs/visibleChrome";

const MAX_SPAN_DEG = 3.0;

const DATA_TYPES: { id: RegionRequest["data_type"]; labelId: string; hintId: string }[] = [
  { id: "admin", labelId: "admin", hintId: "adminHint" },
  { id: "admin_tdt", labelId: "adminTdt", hintId: "adminTdtHint" },
  { id: "roads", labelId: "roads", hintId: "roadsHint" },
  { id: "elevation", labelId: "elevation", hintId: "elevationHint" },
];

interface PlaceHit {
  display_name: string;
  lat: number;
  lon: number;
  bbox: number[] | null;
}

const btn = (primary = false): CSSProperties => ({
  padding: "4px 9px", fontSize: 10.5, cursor: "pointer",
  background: primary ? "var(--accent-dim)" : "transparent",
  color: primary ? "var(--accent-hi)" : "var(--text-2)",
  border: "1px solid var(--border-2)",
});

const inputStyle: CSSProperties = {
  flex: 1, minWidth: 0, padding: "5px 8px", fontSize: 10.5, boxSizing: "border-box",
  border: "1px solid var(--border-2)", borderRadius: 4, background: "var(--bg-3)", color: "var(--text-1)",
};

export default function RegionDownloadSection() {
  const createRegion = useLocalDataStore((s) => s.createRegion);
  const { language } = useI18n();
  const t = useCatalog(REGION_UI, "regionDownload");

  const mapBbox = useRegionExportStore((s) => s.bbox);
  const mapPolygon = useRegionExportStore((s) => s.polygon);
  const setDrawMode = useRegionExportStore((s) => s.setDrawMode);

  const [types, setTypes] = useState<RegionRequest["data_type"][]>(["roads"]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<{ place: string; bbox: [number, number, number, number] } | null>(null);
  const [creating, setCreating] = useState(false);

  // 地名搜索的结果优先；没有就用地图上的框选（含多边形，供高程裁切）
  const selection: { bbox: [number, number, number, number]; place: string | null; polygon: number[][] | null } | null =
    picked
      ? { bbox: picked.bbox, place: picked.place, polygon: null }
      : mapBbox
        ? {
            bbox: [mapBbox.west, mapBbox.south, mapBbox.east, mapBbox.north],
            place: null,
            polygon: mapPolygon,
          }
        : null;

  const span = selection
    ? Math.max(selection.bbox[2] - selection.bbox[0], selection.bbox[3] - selection.bbox[1])
    : 0;
  const tooBig = span > MAX_SPAN_DEG + 1e-6;
  const canSubmit = !!selection && !tooBig && types.length > 0 && !creating;

  const toggleType = (id: RegionRequest["data_type"]) =>
    setTypes((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    try {
      const { data } = await apiClient.get<PlaceHit[]>("/places/search", {
        params: { q, limit: 5, language: "zh-CN,zh,en" },
      });
      setHits(Array.isArray(data) ? data : []);
    } catch {
      setHits([]);   // 搜索失败不该弹全局错误，保持静默并把结果清空
    } finally {
      setSearching(false);
    }
  };

  const pick = (hit: PlaceHit) => {
    // Nominatim 的 boundingbox 是 [south, north, west, east]（SearchBox.tsx 同款解构），
    // 本地数据的 bbox 约定是 [w, s, e, n]，必须换序
    const b = hit.bbox;
    const bbox: [number, number, number, number] = b && b.length === 4
      ? [b[2], b[0], b[3], b[1]]
      : [hit.lon - 0.05, hit.lat - 0.05, hit.lon + 0.05, hit.lat + 0.05];
    setPicked({ place: hit.display_name.split(",")[0].trim() || hit.display_name, bbox });
    setHits([]);
  };

  const submit = async () => {
    if (!selection) return;
    setCreating(true);
    try {
      // 逐类依次创建：每类各自一份数据集，互不阻塞也不互相覆盖
      for (const data_type of types) {
        await createRegion({ data_type, bbox: selection.bbox, polygon: selection.polygon, place: selection.place });
      }
    } finally {
      setCreating(false);
    }
  };

  const fmtBbox = (b: number[]) => `${b[0].toFixed(3)}, ${b[1].toFixed(3)} ~ ${b[2].toFixed(3)}, ${b[3].toFixed(3)}`;

  return (
    <div style={{ border: "1px solid var(--border-2)", padding: 8, marginBottom: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.04em", color: "var(--text-2)", marginBottom: 6 }}>
        {t("title")}
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        <input
          type="text" value={query} placeholder={t("placeholder")}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void search(); }}
          style={inputStyle}
        />
        <button aria-label={t("searchAria")} style={btn(true)} disabled={searching || !query.trim()} onClick={() => void search()}>
          {searching ? t("searching") : t("search")}
        </button>
      </div>

      {hits.length > 0 && (
        <div style={{ border: "1px solid var(--border-2)", marginBottom: 6, maxHeight: 150, overflowY: "auto" }}>
          {hits.map((h, i) => (
            <button
              key={`${h.display_name}-${i}`} onClick={() => pick(h)}
              style={{
                display: "block", width: "100%", textAlign: "left", padding: "5px 7px", fontSize: 10,
                background: "transparent", color: "var(--text-2)", border: "none",
                borderBottom: "1px solid var(--border-2)", cursor: "pointer", overflowWrap: "anywhere",
              }}
            >
              {h.display_name}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
        <button aria-label={t("drawAria")} style={btn()} onClick={() => setDrawMode("rect")}>{t("draw")}</button>
        {selection && (
          <button aria-label={t("clearAria")} style={btn()} onClick={() => { setPicked(null); setDrawMode("off"); }}>{t("clear")}</button>
        )}
      </div>

      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7, marginBottom: 6 }}>
        {selection ? (
          <>
            {t("current", { place: selection.place ? `${selection.place} · ` : "", bbox: fmtBbox(selection.bbox) })}
            {selection.polygon ? t("polygon") : ""}
            <br />{t("span", { n: span.toFixed(2) })}
          </>
        ) : (
          t("empty")
        )}
      </div>
      {selection && !tooBig && types.includes("roads") && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 6, lineHeight: 1.6 }}>{t("roadsPrefix", { note: roadDetailNote(span, language) })}</div>
      )}
      {tooBig && (
        <div role="alert" style={{ fontSize: 10, color: "var(--amber)", marginBottom: 6, lineHeight: 1.6 }}>
          {t("tooBig", { span: span.toFixed(2), max: MAX_SPAN_DEG })}
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
        {DATA_TYPES.map((item) => (
          <label key={item.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer", minWidth: 0 }}>
            <input
              type="checkbox" checked={types.includes(item.id)} aria-label={t(item.labelId)}
              onChange={() => toggleType(item.id)}
            />
            {t(item.labelId)}
            <span style={{ color: "var(--text-3)" }}>· {t(item.hintId)}</span>
          </label>
        ))}
      </div>

      <button
        aria-label={t("submitAria")} style={btn(true)} disabled={!canSubmit} onClick={() => void submit()}
      >
        {creating ? t("submitting") : t("submit", { n: types.length })}
      </button>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
        {t("footnote")}
      </div>
    </div>
  );
}
