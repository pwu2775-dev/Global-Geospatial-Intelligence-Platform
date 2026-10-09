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

const MAX_SPAN_DEG = 3.0;

const DATA_TYPES: { id: RegionRequest["data_type"]; label: string; hint: string }[] = [
  { id: "admin", label: "行政区划边界", hint: "Overpass · GeoJSON" },
  { id: "admin_tdt", label: "行政区划边界（天地图）", hint: "仅中国境内 · 官方口径 · GeoJSON" },
  { id: "roads", label: "路网", hint: "Overpass · GeoJSON" },
  { id: "elevation", label: "高程网格", hint: "Open-Meteo · ASCII Grid" },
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
        按区域下载
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        <input
          type="text" value={query} placeholder="搜索地名（如：深圳市）"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void search(); }}
          style={inputStyle}
        />
        <button aria-label="搜索地名" style={btn(true)} disabled={searching || !query.trim()} onClick={() => void search()}>
          {searching ? "搜索中…" : "搜索"}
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
        <button aria-label="在地图上框选区域" style={btn()} onClick={() => setDrawMode("rect")}>在地图上框选</button>
        {selection && (
          <button aria-label="清除选区" style={btn()} onClick={() => { setPicked(null); setDrawMode("off"); }}>清除选区</button>
        )}
      </div>

      <div style={{ fontSize: 10, color: "var(--text-3)", lineHeight: 1.7, marginBottom: 6 }}>
        {selection ? (
          <>
            当前选区：{selection.place ? `${selection.place} · ` : ""}{fmtBbox(selection.bbox)}
            {selection.polygon ? "（多边形，高程按形状裁切）" : ""}
            <br />跨度 {span.toFixed(2)}°
          </>
        ) : (
          "尚未选择区域：搜索地名，或点「在地图上框选」后在地图上拖出矩形（侧栏可折叠）"
        )}
      </div>
      {selection && !tooBig && types.includes("roads") && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginBottom: 6, lineHeight: 1.6 }}>路网：{roadDetailNote(span)}</div>
      )}
      {tooBig && (
        <div role="alert" style={{ fontSize: 10, color: "var(--amber)", marginBottom: 6, lineHeight: 1.6 }}>
          选区跨度 {span.toFixed(2)}° 超过 {MAX_SPAN_DEG}° 上限（Overpass 与高程接口的共同限制），请缩小范围后重试。
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
        {DATA_TYPES.map((t) => (
          <label key={t.id} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "var(--text-2)", cursor: "pointer" }}>
            <input
              type="checkbox" checked={types.includes(t.id)} aria-label={t.label}
              onChange={() => toggleType(t.id)}
            />
            {t.label}
            <span style={{ color: "var(--text-3)" }}>· {t.hint}</span>
          </label>
        ))}
      </div>

      <button
        aria-label="按选区下载到本地" style={btn(true)} disabled={!canSubmit} onClick={() => void submit()}
      >
        {creating ? "已提交，正在取数…" : `下载所选 ${types.length} 类到本地`}
      </button>
      <div style={{ fontSize: 9.5, color: "var(--text-3)", marginTop: 5, lineHeight: 1.6 }}>
        取数在服务端进行，逐类各自一份；完成后出现在下方「区域数据」里，可检查更新、重新生成或删除。
      </div>
    </div>
  );
}
