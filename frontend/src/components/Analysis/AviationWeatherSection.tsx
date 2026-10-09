/**
 * 分析面板——全球航空气象统计区块（NOAA/NWS AWC）。
 *
 * 与图层共用同一份后端快照：数据独立拉取，图层开关只控制落图，不影响这里的读数。
 * 10 分钟轮询与后端快照 TTL 对齐，不对上游造成额外压力。
 *
 * 口径上必须说清三件事，否则读数会被误读：
 *   · 飞行类别是各站的 **METAR 实测**，不是模式预报；观测时刻在机场详情里逐站显示。
 *   · 上游没给类别的站单列一项，不塞进 VFR，也不用能见度/云底自行推算。
 *   · SIGMET 取数失败时**不得**把危险区显示成 0——那会被读成"当前没有危险区"。
 */

import { useCallback, useState } from "react";
import { Plane } from "lucide-react";
import { fetchAviationSummary, type AviationSummary } from "../../api/aviation";
import { useMapStore } from "../../store/mapStore";
import { usePolling } from "../../hooks/usePolling";
import {
  FLIGHT_CATEGORIES, FLIGHT_CATEGORY_COLORS, FLIGHT_CATEGORY_ZH, hazardColor,
} from "../../utils/aviationWeather";

const POLL_MS = 600000;          // 与后端 METAR/SIGMET 快照 TTL（600s）对齐
const VISIBLE_AIRPORTS = 15;

function Hint({ text }: { text: string }) {
  return (
    <div style={{
      fontSize: 10, lineHeight: 1.6, color: "var(--elevated)",
      borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6,
    }}>
      {text}
    </div>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <div style={{ padding: "7px 6px", minWidth: 0, borderRight: "1px solid var(--border-2)", textAlign: "center" }}>
      <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", fontSize: 13, fontWeight: 700 }}>{value}</div>
      <div style={{ color: "var(--text-3)", fontSize: 8, marginTop: 2 }}>{label}</div>
    </div>
  );
}

function BarRow({ label, value, max, color }: { label: string; value: number; max: number; color?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0", fontSize: 9 }}>
      <span
        style={{ width: 104, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--text-2)", flexShrink: 0 }}
        title={label}
      >
        {label}
      </span>
      <div style={{ flex: 1, height: 8, background: "var(--bg-2)", border: "1px solid var(--border-2)", minWidth: 0 }}>
        <div style={{
          width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%`,
          height: "100%", background: color ?? "var(--accent)", opacity: 0.8,
        }} />
      </div>
      <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flexShrink: 0 }}>
        {value.toLocaleString()}
      </span>
    </div>
  );
}

export default function AviationWeatherSection() {
  const flyTo = useMapStore((s) => s.flyTo);
  const [data, setData] = useState<AviationSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(() => {
    fetchAviationSummary()
      .then((d) => { setData(d); setError(null); })
      .catch((e: any) => {
        const status = e?.response?.status;
        setError(status
          ? `航空气象接口返回 ${status}：上游取数失败。这不表示当前没有航空气象数据。`
          : "航空气象接口不可达：上游取数失败。这不表示当前没有航空气象数据。");
      });
  }, []);

  usePolling(load, POLL_MS);

  const categoryRows = FLIGHT_CATEGORIES.map((c) => ({ c, n: data?.by_category?.[c] ?? 0 }));
  const categorized = categoryRows.reduce((sum, r) => sum + r.n, 0);
  const maxCategory = Math.max(1, ...categoryRows.map((r) => r.n));
  const hazards = data?.hazards ?? [];
  const maxHazard = Math.max(1, ...hazards.map((h) => h.count));
  const lowVis = data?.low_visibility_airports ?? [];
  const shownAirports = showAll ? lowVis : lowVis.slice(0, VISIBLE_AIRPORTS);

  return (
    <>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 14 }}>
        <Plane size={12} strokeWidth={1.8} />全球航空气象（实测）
      </div>

      {error && <Hint text={error} />}

      {data && (
        <>
          <div style={{ display: "flex", border: "1px solid var(--border-2)", marginTop: 6 }}>
            <Kpi value={data.total_stations.toLocaleString()} label="METAR 报站" />
            <Kpi value={categorized.toLocaleString()} label="已给出类别" />
            <Kpi value={(data.uncategorized ?? 0).toLocaleString()} label="未给类别" />
            <Kpi
              value={data.sigmets_error ? "—" : (data.sigmets?.count ?? 0).toLocaleString()}
              label="在效 SIGMET"
            />
          </div>

          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "8px 0 3px" }}>飞行类别分布（实测）</div>
          {categoryRows.map(({ c, n }) => (
            <BarRow
              key={c}
              label={`${c} ${FLIGHT_CATEGORY_ZH[c]}`}
              value={n}
              max={maxCategory}
              color={FLIGHT_CATEGORY_COLORS[c]}
            />
          ))}
          {(data.uncategorized ?? 0) > 0 && (
            <div style={{ fontSize: 9, color: "var(--text-3)", lineHeight: 1.5, marginTop: 3 }}>
              另有 {data.uncategorized.toLocaleString()} 个报站上游未给出飞行类别，既不计入 VFR，也不由本平台按能见度/云底推算。
            </div>
          )}

          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>SIGMET 危险区类型分布</div>
          {data.sigmets_error ? (
            <Hint text={`${data.sigmets_error} 危险区计数暂不可用，而不是 0；不要把这里读成「当前没有危险区」。`} />
          ) : hazards.length === 0 ? (
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>上游当前未返回在效 SIGMET。</div>
          ) : (
            hazards.map((h) => (
              <BarRow key={h.hazard} label={`${h.hazard_zh} ${h.hazard}`} value={h.count} max={maxHazard} color={hazardColor(h.hazard)} />
            ))
          )}

          <div style={{ fontSize: 9, color: "var(--text-3)", margin: "10px 0 3px" }}>
            IFR / LIFR 机场（按能见度与云底判据，共 {lowVis.length.toLocaleString()} 座）
          </div>
          {lowVis.length === 0 ? (
            <div style={{ fontSize: 9, color: "var(--text-3)" }}>当前没有 IFR / LIFR 报站。</div>
          ) : (
            <div style={{ border: "1px solid var(--border-2)", maxHeight: 180, overflowY: "auto" }}>
              {shownAirports.map((a) => (
                <button
                  key={a.station}
                  onClick={() => flyTo(a.lat, a.lon, 9)}
                  title="在地图上定位"
                  style={{
                    display: "flex", alignItems: "center", gap: 6, width: "100%", textAlign: "left",
                    padding: "4px 6px", font: "inherit", fontSize: 9, cursor: "pointer",
                    background: "transparent", color: "var(--text-2)", border: "none",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <span style={{
                    fontFamily: "var(--font-mono)", fontWeight: 700, color: "#0a0f0c",
                    background: FLIGHT_CATEGORY_COLORS[a.flight_category as "IFR" | "LIFR"] ?? "var(--text-faint)",
                    padding: "0 4px", flexShrink: 0,
                  }}>
                    {a.flight_category}
                  </span>
                  <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-1)", flexShrink: 0 }}>{a.station}</span>
                  <span style={{ color: "var(--text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {a.visibility != null ? `能见度 ${a.visibility} 英里` : "能见度未报"}
                  </span>
                </button>
              ))}
            </div>
          )}
          {lowVis.length > VISIBLE_AIRPORTS && (
            <button
              onClick={() => setShowAll((v) => !v)}
              style={{
                marginTop: 4, padding: "4px 6px", width: "100%", font: "inherit", fontSize: 9,
                cursor: "pointer", background: "transparent", color: "var(--text-3)",
                border: "1px solid var(--border-2)",
              }}
            >
              {showAll ? "只显示前 15 座" : `展开其余 ${(lowVis.length - VISIBLE_AIRPORTS).toLocaleString()} 座`}
            </button>
          )}

          <div style={{ fontSize: 9, lineHeight: 1.55, color: "var(--text-3)", marginTop: 9, paddingTop: 7, borderTop: "1px solid var(--border)" }}>
            飞行类别为各站 METAR 实测，不是模式预报；逐站观测时刻见机场详情。
            SIGMET 由各 FIR 气象当局签发，此处经 NOAA/NWS AWC 聚合，AWC 不是原始签发方。
            <div style={{ marginTop: 4 }}>
              <a href="https://aviationweather.gov/data/api/" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent-hi)" }}>
                数据：NOAA/NWS Aviation Weather Center（美国联邦政府作品，公有领域）
              </a>
            </div>
          </div>
        </>
      )}
    </>
  );
}
