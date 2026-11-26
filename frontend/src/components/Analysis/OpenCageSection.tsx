/**
 * 分析面板——地理编码区块（OpenCage）。
 *
 * 诚实口径（与后端一致，前端必须原样传达）：
 *   · 第三方地理编码，地址与边界来自 OpenStreetMap 等贡献者，**不构成官方领土主张**；
 *   · confidence 是置信度(0~10)非精度米数，低置信度只说明匹配不确定，不代表坐标错误；
 *   · 无结果（total_results=0）是「确实没查到」，与上游失败是两回事——失败显示错误，
 *     绝不显示「0 条」冒充「没有该地点」；
 *   · 未配置 OPENCAGE_API_KEY 时后端返回 `enabled:false`，只展示 note 不请求上游。
 *   · 与本项目既有 Nominatim（/places/search、/places/reverse，免密钥，OSM）是**两套独立编
 *     码器**：Nominatim 免密钥但有 1 req/s 限速与用途限制，OpenCage 需 key 但免费 2500/天、
 *     响应更结构化（confidence/components/annotations）。
 */

import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { OPEN_CAGE_SECTION_TEXT } from "../../i18n/catalogs/openCageSectionUi";
import { useState } from "react";
import { MapPin } from "lucide-react";
import {
  fetchOpenCageForward, fetchOpenCageReverse,
  type OpenCageResponse, type OpenCageResult,
} from "../../api/opencage";
import { useMap } from "../MapView/MapView";

function Hint({ text }: { text: string }) {
  return (
    <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
      {text}
    </div>
  );
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

function fmtCoord(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toFixed(6);
}

function fmtConf(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : `${v}/10`;
}

const rowBtnStyle: React.CSSProperties = {
  display: "flex", gap: 8, alignItems: "baseline", width: "100%", textAlign: "left",
  padding: "5px 7px", font: "inherit", fontSize: 10.5, background: "transparent",
  border: "none", borderBottom: "1px solid var(--border-2)", cursor: "pointer", color: "var(--text-2)",
};

const segBtn = (active: boolean): React.CSSProperties => ({
  flex: 1, padding: "6px 4px", fontSize: 10.5, cursor: "pointer",
  fontWeight: active ? 700 : 400,
  border: `1px solid ${active ? "var(--accent)" : "var(--border-2)"}`,
  background: active ? "var(--accent-dim)" : "transparent",
  color: active ? "var(--accent-hi)" : "var(--text-2)",
});

export default function OpenCageSection() {
  const tx = usePanelCatalog(OPEN_CAGE_SECTION_TEXT, "openCageSectionUi");
  const map = useMap();
  const [mode, setMode] = useState<"forward" | "reverse">("forward");

  // 正向
  const [q, setQ] = useState("");
  const [fwd, setFwd] = useState<OpenCageResponse | null>(null);
  const [fwdLoading, setFwdLoading] = useState(false);
  const [fwdError, setFwdError] = useState<string | null>(null);

  // 反向
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [rev, setRev] = useState<OpenCageResponse | null>(null);
  const [revLoading, setRevLoading] = useState(false);
  const [revError, setRevError] = useState<string | null>(null);

  const runForward = () => {
    if (!q.trim()) { setFwdError("请输入地名或地址。"); return; }
    setFwdLoading(true); setFwdError(null); setFwd(null);
    fetchOpenCageForward({ q: q.trim() })
      .then((d) => setFwd(d))
      .catch((e: unknown) => { setFwd(null); setFwdError(errText(e, "OpenCage 正向检索暂不可用")); })
      .finally(() => setFwdLoading(false));
  };

  const useMapCenterForReverse = () => {
    if (!map) return;
    const c = map.getCenter();
    setLat(c.lat.toFixed(6));
    setLon(c.lng.toFixed(6));
  };

  const runReverse = () => {
    const la = Number(lat); const lo = Number(lon);
    if (!(lat.trim() && lon.trim()) || !Number.isFinite(la) || !Number.isFinite(lo)) {
      setRevError("请输入有效经纬度"); return;
    }
    setRevLoading(true); setRevError(null); setRev(null);
    fetchOpenCageReverse({ lat: la, lon: lo })
      .then((d) => setRev(d))
      .catch((e: unknown) => { setRev(null); setRevError(errText(e, "OpenCage 反向检索暂不可用")); })
      .finally(() => setRevLoading(false));
  };

  const flyTo = (r: OpenCageResult) => {
    if (r.latitude !== null && r.longitude !== null && map) {
      map.flyTo({ center: [r.longitude, r.latitude], zoom: Math.max(map.getZoom(), 10), duration: 800 });
    }
  };

  const activeFwd = fwd && fwd.enabled;
  const activeRev = rev && rev.enabled;
  const configured = activeFwd || (!fwd && mode === "reverse");

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <MapPin size={12} strokeWidth={1.8} />地理编码（OpenCage）
      </div>
      <Hint text={"第三方地理编码（OpenCage），地址与边界来自 OpenStreetMap 等贡献者，不构成官方领土主张。与本项目既有的 Nominatim 搜索是两个独立编码器；需免费 OPENCAGE_API_KEY（2500 次/天），未配置只显示说明。"} />

      {/* 模式切换 */}
      <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
        <button type="button" onClick={() => setMode("forward")} style={segBtn(mode === "forward")}>正向（地名 → 坐标）</button>
        <button type="button" onClick={() => setMode("reverse")} style={segBtn(mode === "reverse")}>反向（坐标 → 地名）</button>
      </div>

      {/* 未配置 key */}
      {fwd && !fwd.enabled && mode === "forward" && <Hint text={fwd.note} />}
      {rev && !rev.enabled && mode === "reverse" && <Hint text={rev.note} />}

      {mode === "forward" ? (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: "flex", gap: 4 }}>
            <input
              aria-label="OpenCage 正向查询"
              value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="地名/地址，如 Berlin 或 北京市朝阳区"
              style={{ flex: 1, fontSize: 10.5, padding: "4px 6px" }}
            />
            <button type="button" onClick={runForward} disabled={fwdLoading}
              style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}>
              {fwdLoading ? tx("querying") : "查询"}
            </button>
          </div>
          {fwdError && <Hint text={fwdError} />}
          {activeFwd && <ResultList res={fwd} onLocate={flyTo} />}
        </div>
      ) : (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            <input
              aria-label="OpenCage 纬度" value={lat} onChange={(e) => setLat(e.target.value)}
              placeholder="纬度" style={{ width: 90, fontSize: 10, padding: "3px 5px" }}
            />
            <input
              aria-label="OpenCage 经度" value={lon} onChange={(e) => setLon(e.target.value)}
              placeholder="经度" style={{ width: 90, fontSize: 10, padding: "3px 5px" }}
            />
            <button type="button" onClick={useMapCenterForReverse} style={{ fontSize: 9.5, padding: "3px 6px", cursor: "pointer", border: "1px solid var(--border-2)", background: "transparent", color: "var(--text-2)" }}>
              {tx("getMapCenter")}
            </button>
            <button type="button" onClick={runReverse} disabled={revLoading}
              style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}>
              {revLoading ? tx("querying") : "查询"}
            </button>
          </div>
          {revError && <Hint text={revError} />}
          {activeRev && <ResultList res={rev} onLocate={flyTo} />}
        </div>
      )}
      {!configured && mode === "forward" && fwd && <Hint text="配置 OPENCAGE_API_KEY 后即可查询。" />}
    </div>
  );
}

function ResultList({ res, onLocate }: { res: OpenCageResponse; onLocate: (r: OpenCageResult) => void }) {
  const tx = usePanelCatalog(OPEN_CAGE_SECTION_TEXT, "openCageSectionUi");
  if (!res.enabled) return null;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 10, color: "var(--text-2)" }}>
        {tx("message") + " "} {res.count} {" " + tx("entries")}{res.total_results != null ? `（上游 total_results=${res.total_results}）` : ""}。
      </div>
      {res.count === 0 && (
        <div style={{ fontSize: 10, color: "var(--text-3)", marginTop: 4 }}>没有查到该地点（是「确实没有」，与上游失败不同）。</div>
      )}
      {res.results.length > 0 && (
        <div style={{ maxHeight: 240, overflowY: "auto", marginTop: 6, border: "1px solid var(--border-2)" }}>
          {res.results.map((r, i) => {
            const locatable = r.latitude !== null && r.longitude !== null;
            return (
              <button key={i} type="button" onClick={() => onLocate(r)} style={rowBtnStyle}>
                <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", textAlign: "left" }}>
                  {r.formatted ?? "—"}
                </span>
                <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-3)" }}>
                  {locatable ? `${fmtCoord(r.latitude)}, ${fmtCoord(r.longitude)}` : tx("noCoordinates")}
                </span>
                <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9, color: "var(--text-3)" }}>置信 {fmtConf(r.confidence)}</span>
              </button>
            );
          })}
        </div>
      )}
      {res.rate && res.rate.remaining != null && (
        <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 6, lineHeight: 1.6 }}>
          今日剩余额度 {res.rate.remaining}/{res.rate.limit ?? "—"}。
        </div>
      )}
      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 4, lineHeight: 1.6 }}>
        {res.attribution ?? "OpenCage Geocoding · 数据来自 OpenStreetMap 等贡献者（ODbL）"}
        {res.note ? ` · ${res.note}` : ""}
      </div>
    </div>
  );
}