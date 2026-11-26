/**
 * 分析面板——美国水文实测（USGS NWIS）区块。
 *
 * 诚实口径：仅覆盖**美国**（USGS 全国水位网），**不是全球**；`00065` 水位是**当地标尺读数**
 * （本地基准），**不是绝对高程**；实时值为临时数据（provisional），可能随后修订。页头原样
 * 显示后端 `note`。缺失值（结冰等，qualifier 常为 `Ice`）显示 `—`，**绝不显示 0**
 * （0 是合法实测值）。
 */

import { useCatalog as usePanelCatalog } from "../../i18n/catalog";
import { HYDROLOGY_SECTION_TEXT } from "../../i18n/catalogs/hydrologySectionUi";
import { useState } from "react";
import { Droplets } from "lucide-react";
import {
  fetchNwisCurrent, fetchNwisSites,
  type NwisCurrentResponse, type NwisSitesResponse,
} from "../../api/naturalObservations";
import { useMapStore } from "../../store/mapStore";

const PARAMS: [string, string][] = [
  ["00060", "流量 (cfs)"], ["00065", "水位 (ft)"], ["00010", "水温 (°C)"],
  ["00045", "降水 (in)"], ["00400", "pH"],
];

function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("zh-CN", { maximumFractionDigits: digits });
}

function errText(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

export default function HydrologySection() {
  const tx = usePanelCatalog(HYDROLOGY_SECTION_TEXT, "hydrologySectionUi");
  const [parameter, setParameter] = useState("00060");
  const [sitesInput, setSitesInput] = useState("");
  const [current, setCurrent] = useState<NwisCurrentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [huc, setHuc] = useState("");
  const [hucData, setHucData] = useState<NwisSitesResponse | null>(null);
  const [hucError, setHucError] = useState<string | null>(null);
  const [hucLoading, setHucLoading] = useState(false);

  const queryCurrent = () => {
    const sites = sitesInput.trim();
    if (!sites) { setError("请输入站点号（逗号分隔，最多 10 个）"); return; }
    setLoading(true);
    setError(null);
    fetchNwisCurrent({ sites, parameter })
      .then((d) => setCurrent(d))
      .catch((e: unknown) => { setCurrent(null); setError(errText(e, "NWIS 数据请求失败")); })
      .finally(() => setLoading(false));
  };

  const queryHuc = () => {
    const code = huc.trim();
    if (!code) { setHucError("请输入水文分区码 HUC"); return; }
    setHucLoading(true);
    setHucError(null);
    fetchNwisSites({ huc: code, parameter })
      .then((d) => setHucData(d))
      .catch((e: unknown) => { setHucData(null); setHucError(errText(e, "NWIS 站点目录不可用")); })
      .finally(() => setHucLoading(false));
  };

  return (
    <div style={{ marginTop: 20 }}>
      <div className="section-label" style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <Droplets size={12} strokeWidth={1.8} />美国水文实测（USGS NWIS）
      </div>

      {current?.note && (
        <div style={{ fontSize: 10, lineHeight: 1.6, color: "var(--elevated)", borderLeft: "2px solid var(--elevated)", paddingLeft: 6, marginTop: 6 }}>
          {current.note}
        </div>
      )}

      <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
        <select aria-label="水文参数" value={parameter} onChange={(e) => setParameter(e.target.value)}
          style={{ fontSize: 10.5, padding: "3px 5px" }}>
          {PARAMS.map(([v, label]) => <option key={v} value={v}>{v} {label}</option>)}
        </select>
        <input
          aria-label="站点号"
          value={sitesInput}
          onChange={(e) => setSitesInput(e.target.value)}
          placeholder="站点号，逗号分隔，如 01646500"
          style={{ flex: 1, minWidth: 120, fontSize: 10.5, padding: "4px 6px" }}
        />
        <button type="button" onClick={queryCurrent} disabled={loading}
          style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--text-2)" }}>
          {loading ? tx("querying") : "查询"}
        </button>
      </div>

      {error && <div style={{ fontSize: 10.5, color: "var(--critical)", marginTop: 6 }}>{error}</div>}

      {current && !error && (
        <div style={{ marginTop: 8, border: "1px solid var(--border-2)" }}>
          {current.sites.length === 0 ? (
            <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 6px" }}>
              该查询未返回观测（站点号/参数可能无实时数据）。
            </div>
          ) : current.sites.map((s, i) => {
            const gl = s.geolocation;
            const locatable = gl?.lat !== null && gl?.lon !== null && gl?.lat !== undefined && gl?.lon !== undefined;
            return (
              <div key={`${s.site ?? "s"}-${i}`}
                onClick={() => { if (locatable) useMapStore.getState().flyTo(gl.lat as number, gl.lon as number, 9); }}
                title={locatable ? tx("locateOnMap") : tx("noCoordinates")}
                style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "5px 7px", fontSize: 10.5, borderBottom: "1px solid var(--border-2)", cursor: locatable ? "pointer" : "default" }}>
                <span style={{ flex: 1, minWidth: 0, color: "var(--text-1)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {s.name ?? s.site ?? "—"}
                </span>
                <span style={{ flexShrink: 0, color: "var(--text-3)" }}>{s.param_label ?? "—"}</span>
                <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>
                  {s.value === null || s.value === undefined
                    ? "—"
                    : `${fmt(s.value)}${s.unit ? ` ${s.unit}` : ""}`}
                </span>
                <span style={{ flexShrink: 0, color: "var(--text-3)", fontSize: 9 }}>{s.dateTime ?? "—"}</span>
                {s.qualifiers.length > 0 && (
                  <span style={{ flexShrink: 0, fontSize: 8.5, color: "var(--text-3)" }}>[{s.qualifiers.join(",")}]</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: 12, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
        <div style={{ fontSize: 10, color: "var(--text-2)", marginBottom: 5 }}>按水文分区查站点（HUC）</div>
        <div style={{ display: "flex", gap: 4 }}>
          <input
            aria-label="水文分区码 HUC"
            value={huc}
            onChange={(e) => setHuc(e.target.value)}
            placeholder={tx("messageHucSuchAs02070010")}
            style={{ flex: 1, minWidth: 0, fontSize: 10.5, padding: "4px 6px" }}
          />
          <button type="button" onClick={queryHuc} disabled={hucLoading}
            style={{ fontSize: 10.5, padding: "4px 10px", cursor: "pointer", border: "1px solid var(--border-2)", background: "var(--bg-2)", color: "var(--text-2)" }}>
            {hucLoading ? tx("checkSite") : tx("checkSiteButton")}
          </button>
        </div>

        {hucError && <div style={{ fontSize: 10, color: "var(--critical)", marginTop: 5 }}>{hucError}</div>}

        {hucData && !hucError && (
          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border-2)", marginTop: 6 }}>
            {hucData.sites.length === 0 ? (
              <div style={{ fontSize: 10, color: "var(--text-3)", padding: "8px 6px" }}>{tx("noSiteFound")}</div>
            ) : hucData.sites.map((s, i) => (
              <button key={`${s.site_no}-${i}`} type="button" onClick={() => setSitesInput(s.site_no)}
                title={tx("clickToEnterQuery")}
                style={{ display: "flex", gap: 8, alignItems: "baseline", width: "100%", textAlign: "left", padding: "5px 7px", font: "inherit", fontSize: 10.5, background: "transparent", border: "none", borderBottom: "1px solid var(--border-2)", cursor: "pointer", color: "var(--text-2)" }}>
                <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", color: "var(--text-1)" }}>{s.site_no}</span>
                <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name ?? "—"}</span>
                <span style={{ flexShrink: 0, fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--text-3)" }}>
                  {s.lat !== null && s.lon !== null ? `(${fmt(s.lat)}, ${fmt(s.lon)})` : tx("noCoordinates")}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div style={{ fontSize: 9, color: "var(--text-3)", marginTop: 8, lineHeight: 1.6 }}>
        {current?.attribution || tx("messageUsgsNationalWaterInformationSystemNwis")}
      </div>
    </div>
  );
}
